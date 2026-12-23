// 没有 WebGL2 时的二维画法：同一套站位、缩放、投影与镜头，少了火光抖动、边缘光、湿地倒影与风纹；决战战场边沿那道火墙也不画。
export function create2D(canvas) {
  const x = canvas.getContext('2d');
  if (!x) return null;
  const sil = new Map();
  const silhouette = (img, col) => {
    if (!sil.has(img)) {
      const c = document.createElement('canvas'); c.width = 150; c.height = 225;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, 150, 225); g.globalCompositeOperation = 'source-in'; g.fillStyle = `rgb(${col.map((v) => Math.round(v * 200)).join(',')})`; g.fillRect(0, 0, 150, 225);
      sil.set(img, c);
    }
    return sil.get(img);
  };
  return {
    kind: '2d', warm() {}, drop() {},
    render(S) {
      const { view, cam, env, light } = S, { rig } = view, st = S.stage;
      const px = canvas.width / view.LW;
      x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#1b130d'; x.fillRect(0, 0, canvas.width, canvas.height);
      const m = cam.z * px;
      x.setTransform(m, 0, 0, m, canvas.width / 2 - cam.x * m, canvas.height / 2 - cam.y * m);
      const left = rig.cx - st.ax * st.s, w = 1536 * st.s, f = S.floorRow;
      if (S.plate) { x.drawImage(S.plate, 0, 0, 1536, f, left, st.y - f * st.s, w, f * st.s + 1); x.drawImage(S.plate, 0, f, 1536, 1024 - f, left, st.y, w, st.bottom - st.y); }
      const at = (X, d, z) => [rig.cx + (rig.F * (X - cam.dolly)) / d, rig.HZ + (rig.F * (rig.CH - z)) / d, rig.F / d];
      const sprites = [...S.units, ...S.sprites].filter((u) => u.frame?.img && u.alpha > 0.01).sort((a, b) => b.d - a.d);
      for (const u of S.units) {
        if (!u.frame?.img || u.alpha < 0.01) continue;
        const [a, b, s] = at(u.X + u.ox, u.d, 0), fr = u.frame, H = fr.fy * fr.mpp * u.size * s;
        x.save(); x.globalAlpha = 0.5 * u.alpha; x.translate(a, b); x.transform(u.face, 0, 0, 1, 0, 0); x.transform(1, 0, -light.shadow[0] * u.face, light.shadow[1] * 0.5, 0, 0);
        const k = fr.mpp * u.size * s; x.scale(1, -1); x.scale(1, -1); x.drawImage(silhouette(fr.img, light.shadowCol), -fr.fx * k, -H, fr.w * k, fr.h * k); x.restore();
      }
      for (const r of S.rings) if (r.a > 0.01) { const [a, b, s] = at(r.X, r.d, 0); x.globalAlpha = r.a; x.strokeStyle = `rgb(${r.c1.map((v) => Math.round(v * 255)).join(',')})`; x.lineWidth = 3; x.beginPath();
        if (r.line) { const p = at(r.X - r.line[0], r.d - r.line[1], 0), q = at(r.X + r.line[0], r.d + r.line[1], 0); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); } else {
          const w = r.r * s * 0.86, hh = r.r * s * 0.26; x.ellipse(a, b, w, hh, 0, 0, 7);
          if (r.kind === 5) for (const [cx, cy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(a + cx * w * 0.6, b + cy * hh * 0.6); x.lineTo(a + cx * w * 1.3, b + cy * hh * 1.3); }
        }
        x.stroke();
      }
      for (const u of sprites) {
        const fr = u.frame, [a, b, s] = at(u.X + u.ox, u.d, u.z), k = fr.mpp * u.size * s, uv = fr.uv ?? [0, 0, 1, 1];
        x.save(); x.globalAlpha = u.alpha * (1 - u.dissolve); x.translate(a, b); x.scale(u.face, 1); x.rotate(u.rot); x.transform(u.sx, 0, -u.lean, u.sy, 0, 0);
        const iw = fr.img.width, ih = fr.img.height;
        if (u.gray > 0.3 || u.flashA > 0.3) x.filter = `grayscale(${u.gray}) brightness(${1 + u.flashA * 1.5 - u.gray * 0.35})`;
        x.drawImage(fr.img, uv[0] * iw, uv[1] * ih, uv[2] * iw, uv[3] * ih, -fr.fx * k, -fr.fy * k, fr.w * k, fr.h * k);
        if (u.echo > 0.01 && u.echoFrame && u.pose === 'idle') { const e = u.echoFrame, q = e.mpp * u.size * s; x.globalAlpha = u.echo * u.alpha; x.drawImage(e.img, -e.fx * q, -e.fy * q, e.w * q, e.h * q); }
        if (u.bladeA && fr.blades) { x.filter = 'none'; x.globalAlpha = Math.min(1, Math.abs(u.bladeA)) * u.alpha * 0.55; x.globalCompositeOperation = u.bladeA > 0 ? 'lighter' : 'source-over'; x.strokeStyle = u.bladeA > 0 ? `rgb(${u.bladeCol.map((v) => Math.round(v * 255)).join(',')})` : '#26242a'; x.lineCap = 'round'; x.lineWidth = 0.07 * s; for (const [a1, b1, a2, b2] of fr.blades) { x.beginPath(); x.moveTo((a1 - fr.fx) * k, (b1 - fr.fy) * k); x.lineTo((a2 - fr.fx) * k, (b2 - fr.fy) * k); x.stroke(); } }
        x.restore();
      }
      x.setTransform(1, 0, 0, 1, 0, 0);
      if (env.dim > 0.02) { x.globalAlpha = env.dim * 0.6; x.fillStyle = '#0a0604'; x.fillRect(0, 0, canvas.width, canvas.height); }
      if (env.veil[3] > 0.01) { x.globalAlpha = env.veil[3]; x.fillStyle = `rgb(${env.veil.slice(0, 3).map((v) => Math.round(v * 255)).join(',')})`; x.fillRect(0, 0, canvas.width, canvas.height); }
      x.globalAlpha = 1;
    },
    destroy() { sil.clear(); },
  };
}
