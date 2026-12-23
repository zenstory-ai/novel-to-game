// 战斗镜头：在逻辑画布上推近、停住、拉回。它不碰震屏层——震屏是外层容器的位移，两者相乘互不覆盖。
import { fitView, project, STAGES } from '../data/stages.js';

export function createCamera(bg) {
  const cam = { x: 0, y: 0, z: 1, dolly: 0, roll: 0 }; // x,y：画面中心对准的逻辑坐标；dolly：横移（米），只产生视差
  let view = fitView(1280, 720);
  let home = { x: 640, y: 360 };

  // 画面中心不得越过底景边缘：先算可用范围，再收
  function clampTo(c) {
    const st = STAGES[bg][view.tall ? 'tall' : 'wide'];
    const left = view.rig.cx - st.ax * st.s, right = left + 1536 * st.s;
    const top = st.y - STAGES[bg].floor * st.s, bottom = st.bottom;
    const hw = view.LW / 2 / c.z, hh = view.LH / 2 / c.z, m = 6;
    const lim = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
    return { ...c, x: lim(c.x, left + hw + m, right - hw - m), y: lim(c.y, top + hh + m, bottom - hh - m) };
  }
  return {
    cam,
    get view() { return view; },
    get home() { return home; },
    resize(w, h) { view = fitView(w, h); home = { x: view.rig.cx, y: view.top + view.LH / 2 }; return view; },
    // 下令时面板占掉画面下缘：整幅画面上移，把站位带让出来
    // cover：站位带下缘的余量里先让掉状态标签（must 是名牌血条的下缘），把最高那位的头留在顶条（barPx）以下
    framing(panelPx, bandBottom, { barPx = 0, headTop = Infinity, must = bandBottom } = {}) {
      const visibleBottom = view.top + view.LH - panelPx / view.k, spare = visibleBottom - bandBottom;
      // 竖屏收起指令台后下方会空出一大截：把战场往下放，天空多露一些
      if (view.tall && spare > 0) return clampTo({ x: home.x, y: home.y - spare * 0.5, z: 1, dolly: 0, roll: 0 });
      return clampTo({ x: home.x, y: home.y + Math.max(0, must - visibleBottom, Math.min(bandBottom - visibleBottom, headTop - view.top - barPx / view.k)), z: 1, dolly: 0, roll: 0 });
    },
    clampTo,
    // 逻辑坐标 → CSS 像素（含镜头）
    toCss(p) { return { x: ((p.x - cam.x) * cam.z + view.LW / 2) * view.k, y: ((p.y - cam.y) * cam.z + view.LH / 2) * view.k }; },
    // 逻辑坐标 → 不带镜头的 CSS 像素；特效与飘字都按它摆，再整体套一次镜头
    toBase(p) { return { x: (p.x - view.left) * view.k, y: (p.y - view.top) * view.k }; },
    // 不带镜头的像素到屏幕像素的变换：屏幕 = 基准 × z + (tx, ty)
    matrix() {
      const a = this.toBase({ x: cam.x, y: cam.y });
      return { z: cam.z, tx: (view.LW * view.k) / 2 - a.x * cam.z, ty: (view.LH * view.k) / 2 - a.y * cam.z };
    },
    at(X, d, z = 0) { return project(view.rig, X, d, z, cam.dolly); },
  };
}
