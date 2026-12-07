const tabs = [...document.querySelectorAll('[role="tab"]')]
const demoTitle = document.querySelector('#demo-title')

function selectTab(tab, focus = false) {
  for (const control of tabs) {
    const active = control === tab
    control.setAttribute('aria-selected', String(active))
    control.tabIndex = active ? 0 : -1
    document.getElementById(control.getAttribute('aria-controls')).hidden = !active
  }
  demoTitle.textContent = tab.textContent
  if (focus) tab.focus()
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectTab(tab))
  tab.addEventListener('keydown', event => {
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    selectTab(tabs[next], true)
  })
})
