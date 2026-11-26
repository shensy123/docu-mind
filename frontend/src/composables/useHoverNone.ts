// 触屏判定组合式(移动端做全 A1,2026-11-26):主输入设备无悬停能力((hover: none))即触屏——手机/平板。
// 判定按设备能力而非屏幕宽度:电脑把窗口拉窄时鼠标悬停是正常行为,提示气泡应保留;
// 用途=触屏下关闭悬停提示气泡(CvPanel/FileManagerPage/vHeaderOperate)+触屏态悬停依赖样式豁免(CvMenu/FileTree)
export function useHoverNone() {
  const isHoverNone = ref(false)
  if (typeof window !== 'undefined' && window.matchMedia) {
    const mql = window.matchMedia('(hover: none)')
    isHoverNone.value = mql.matches
    const onChange = (event: MediaQueryListEvent) => {
      isHoverNone.value = event.matches
    }
    mql.addEventListener('change', onChange)
    onScopeDispose(() => mql.removeEventListener('change', onChange))
  }
  return isHoverNone
}
