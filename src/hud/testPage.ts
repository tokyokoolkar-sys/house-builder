// Just enough of a page for react-dom to draw a component into and hear keys and the pointer from: the tests run without a browser.
// Import it before anything that imports react-dom. What it leaves out it does not have, so a test that needs more fails loudly.
import { readFileSync } from 'node:fs'

type Listener = { type: string; run: (event: PageEvent) => void; capture: boolean; once: boolean }

export class PageEvent {
  target: unknown = null
  currentTarget: unknown = null
  defaultPrevented = false
  stopped = false
  readonly timeStamp = 0
  readonly type: string
  readonly bubbles: boolean
  constructor(type: string, more: object = {}, bubbles = true) {
    this.type = type
    this.bubbles = bubbles
    Object.assign(this, more)
  }
  preventDefault() {
    this.defaultPrevented = true
  }
  stopPropagation() {
    this.stopped = true
  }
}

class Heard {
  private listeners: Listener[] = []
  addEventListener(type: string, run: Listener['run'], options?: boolean | { capture?: boolean; once?: boolean }) {
    const { capture = false, once = false } = typeof options === 'object' ? options : { capture: options }
    this.listeners.push({ type, run, capture, once })
  }
  removeEventListener(type: string, run: Listener['run'], options?: boolean | { capture?: boolean }) {
    const capture = typeof options === 'object' ? (options.capture ?? false) : (options ?? false)
    this.listeners = this.listeners.filter((one) => one.type !== type || one.run !== run || one.capture !== capture)
  }
  hear(event: PageEvent, capture: boolean) {
    event.currentTarget = this
    for (const one of [...this.listeners]) if (one.type === event.type && one.capture === capture) one.run.call(this, event)
  }
}

/** The classes a stylesheet shows, of those it hides: `.a[data-b] { visibility: visible }`, read from the file itself. */
function shownBy(css: string): (element: PageElement) => boolean {
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  const saying = (value: string) => rules.filter(([, , body]) => body.includes(`visibility: ${value}`)).flatMap(([, names]) => names.split(',').map((name) => name.trim()))
  const [hidden, visible] = [saying('hidden'), saying('visible')]
  return (element) => {
    for (let at: PageElement | null = element; at; at = at.parentNode) {
      if (visible.some((name) => at!.matches(name))) return true
      if (hidden.some((name) => at!.matches(name))) return false
    }
    return true
  }
}
let isShown: (element: PageElement) => boolean = () => true
/** The styles that say what is out of sight: nothing there takes the focus. */
export const useStyles = (path: string): void => void (isShown = shownBy(readFileSync(path, 'utf8')))

export class PageElement extends Heard {
  nodeType = 1
  parentNode: PageElement | null = null
  childNodes: PageElement[] = []
  attributes: Record<string, string> = {}
  style: Record<string, string> = {}
  namespaceURI = 'http://www.w3.org/1999/xhtml'
  selected = false
  readonly nodeName: string
  private text = ''
  constructor(name: string) {
    super()
    this.nodeName = name.toUpperCase()
  }
  get tagName() {
    return this.nodeName
  }
  get ownerDocument() {
    return page
  }
  get type() {
    return this.attributes.type ?? ''
  }
  set type(type: string) {
    this.attributes.type = type
  }
  get firstChild(): PageElement | null {
    return this.childNodes[0] ?? null
  }
  get lastChild(): PageElement | null {
    return this.childNodes.at(-1) ?? null
  }
  get nextSibling(): PageElement | null {
    return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null
  }
  get textContent(): string {
    return this.text + this.childNodes.map((child) => child.textContent).join('')
  }
  set textContent(text: string) {
    this.childNodes = []
    this.text = text
  }
  set nodeValue(text: string) {
    this.text = text
  }
  appendChild(child: PageElement) {
    return this.insertBefore(child, null)
  }
  insertBefore(child: PageElement, before: PageElement | null) {
    child.parentNode?.removeChild(child)
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child)
    child.parentNode = this
    return child
  }
  removeChild(child: PageElement) {
    if (child.contains(page.activeElement)) page.activeElement = page.body
    this.childNodes = this.childNodes.filter((one) => one !== child)
    child.parentNode = null
    return child
  }
  setAttribute(name: string, value: unknown) {
    this.attributes[name] = String(value)
  }
  removeAttribute(name: string) {
    delete this.attributes[name]
  }
  toggleAttribute(name: string, on: boolean) {
    if (on) this.setAttribute(name, '')
    else this.removeAttribute(name)
  }
  contains(other: PageElement | null): boolean {
    return other !== null && (other === this || this.contains(other.parentNode))
  }
  /** Of the selectors a stylesheet or a component here has: a class, attributes that are there, and none of `:not`. */
  matches(selector: string): boolean {
    if (selector === ':focus-visible') return page.activeElement === this
    if (!/^\.[\w-]+(\[[\w-]+\])*$/.test(selector)) return false
    const [, name] = /^\.([\w-]+)/.exec(selector)!
    const asked = [...selector.matchAll(/\[([\w-]+)\]/g)].map(([, attribute]) => attribute)
    return (this.attributes.class ?? '').split(' ').includes(name) && asked.every((attribute) => attribute in this.attributes)
  }
  find(is: (element: PageElement) => boolean): PageElement[] {
    return [...(is(this) ? [this] : []), ...this.childNodes.flatMap((child) => child.find(is))]
  }
  querySelector(name: string): PageElement | null {
    return this.find((one) => one.nodeName === name.toUpperCase())[0] ?? null
  }
  select() {
    this.selected = true
  }
  focus() {
    const was = page.activeElement
    if (was === this || !isShown(this)) return
    was?.blur()
    page.activeElement = this
    this.send('focusin')
  }
  blur() {
    if (page.activeElement !== this) return
    page.activeElement = page.body
    this.send('focusout')
  }
  /** It and all it stands in, itself first. */
  line(): PageElement[] {
    return [this, ...(this.parentNode?.line() ?? [])]
  }
  /** An event as the browser sends it: down from the window and up again. */
  send(type: string, more: object = {}): PageEvent {
    const event = new PageEvent(type, more)
    event.target = this
    const up: Heard[] = [...this.line(), page, view]
    for (const at of [...up].reverse()) if (!event.stopped) at.hear(event, true)
    for (const at of up) if (!event.stopped) at.hear(event, false)
    return event
  }
}

/** React follows what a field holds through the property of its class, as it is in a browser. */
class PageInput extends PageElement {
  private held = ''
  get value() {
    return this.held
  }
  set value(value: string) {
    this.held = value
  }
  setSelectionRange() {}
}
class PageCanvas extends PageElement {}
class NoFrame {}

class Page extends Heard {
  nodeType = 9
  nodeName = '#document'
  /** that there is one says to react-dom that fields send input events */
  oninput = null
  body = null as unknown as PageElement
  activeElement: PageElement | null = null
  get documentElement() {
    return this.body
  }
  get defaultView() {
    return view
  }
  createElement(name: string) {
    return name === 'input' ? new PageInput(name) : name === 'canvas' ? new PageCanvas(name) : new PageElement(name)
  }
  createElementNS(_: string, name: string) {
    return this.createElement(name)
  }
  createTextNode(text: string) {
    const node = new PageElement('#text')
    node.nodeType = 3
    node.textContent = text
    return node
  }
  querySelector(): null {
    return null
  }
}

export const page = new Page()
page.body = new PageElement('body')
page.activeElement = page.body
const view = Object.assign(new Heard(), { document: page, HTMLIFrameElement: NoFrame, HTMLCanvasElement: PageCanvas, event: undefined, getSelection: () => ({ anchorNode: null, anchorOffset: 0, focusNode: null, focusOffset: 0, rangeCount: 0 }) })

class NoSizes {
  observe() {}
  unobserve() {}
}
Object.assign(globalThis, { window: view, document: page, HTMLIFrameElement: NoFrame, HTMLCanvasElement: PageCanvas, ResizeObserver: NoSizes, IS_REACT_ACT_ENVIRONMENT: true })

/** Types in the field that has the focus, in place of what it holds. */
export function typeText(text: string): void {
  const field = page.activeElement
  if (!(field instanceof PageInput)) throw new Error('no field has the focus')
  Object.getOwnPropertyDescriptor(PageInput.prototype, 'value')!.set!.call(field, text)
  field.send('input')
}

/** A key pressed and let go: Enter then clicks the button that has the focus by that time, unless the press was taken. */
export function pressKey(key: string, more: object = {}): void {
  const { defaultPrevented } = page.activeElement!.send('keydown', { key, ...more })
  const now = page.activeElement
  if (key === 'Enter' && !defaultPrevented && now?.nodeName === 'BUTTON') now.send('click', { button: 0 })
  now?.send('keyup', { key, ...more })
}
