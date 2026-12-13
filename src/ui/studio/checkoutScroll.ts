/** The header and the phone's next action cover the ends of the viewport. */
export function revealCheckout(target: HTMLElement, mode: 'navigate' | 'reveal' = 'reveal') {
  const top = (document.getElementById('checkout-header')?.getBoundingClientRect().bottom ?? 0) + 12
  const next = document.getElementById('checkout-next')
  const bottom = (next && getComputedStyle(next).position === 'sticky' ? next.getBoundingClientRect().top : window.innerHeight) - 12
  const rect = target.getBoundingClientRect()
  if (mode === 'reveal' && rect.top >= top && rect.bottom <= bottom) return
  const smooth = mode === 'navigate' && !matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollBy({ top: rect.top - top, behavior: smooth ? 'smooth' : 'instant' })
}
