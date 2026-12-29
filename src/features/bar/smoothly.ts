/** How a line is scrolled by a press: with less motion it is there at once. */
export const smoothly = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth')
