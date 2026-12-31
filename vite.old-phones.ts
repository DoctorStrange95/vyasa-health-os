// Styles for older phones (Chrome before 88 on Android, Safari before 14.1 on iPhone).
// Runs after the style layers are removed (see vite.config.ts). Every change here only ADDS
// something that old browsers read; newer phones keep using the rules already there, so they
// look exactly the same.
//
//  1. Starting values: Tailwind gives older Safari and Firefox the starting values for borders,
//     shadows, rings and gradients in a separate block. Chrome before 85 needs them too, or
//     borders and shadows vanish. Chrome 85+ has content-visibility, so it skips the block.
//  2. Spacing written as padding-inline / margin-block / inset etc. (Chrome 87+, Safari 14.1+):
//     the plain left/right/top/bottom form is put just before it. Newer browsers read the line
//     after it, which wins. The app is left-to-right only, so inline-start is always left.
//  3. Rules written with :where() (Chrome 88+, Safari 14+), such as "space between items" and
//     the dividers: a copy without :where() that only old browsers use, inside
//     "@supports not selector(:where(a))" (newer browsers know :where, so they skip it).
//  4. Gradients: Tailwind writes the direction as "to right in oklab", which browsers before
//     Chrome 111 / Safari 16.2 reject, dropping the whole background. The plain direction is the
//     default and the "in oklab" one sits in a block only browsers that understand it read.
//  5. Sliding, growing and turning: Tailwind uses the translate / scale / rotate properties
//     (Chrome 104+, Safari 14.1+). Without them a side menu meant to sit off-screen stays on
//     screen. Old browsers get the same movement as one "transform", inside
//     "@supports not (translate: 0)" (newer browsers know translate, so they skip it).

type Parent = { type: string; selector?: string; name?: string; parent?: Parent; after(node: unknown): unknown }
type Decl = {
  prop: string; value: string; parent?: Parent
  cloneBefore(overrides: { prop: string; value: string }): unknown
  clone(overrides: { value: string }): unknown
}
type Rule = { selector: string; clone(overrides: { selector: string }): unknown; after(node: unknown): unknown }
type Root = {
  prepend(node: unknown): unknown
  walkAtRules(name: string, cb: (rule: { params: string }) => void): void
  walkRules(cb: (rule: Rule) => void): void
  walkDecls(cb: (decl: Decl) => void): void
  walkDecls(prop: string, cb: (decl: Decl) => void): void
}
type Helpers = {
  AtRule: new (opts: { name: string; params: string }) => { append(node: unknown): unknown }
  Rule: new (opts: { selector: string }) => { append(...nodes: unknown[]): unknown }
}

const OLD_ONLY = 'not selector(:where(a))'
const KNOWS_OKLAB_GRADIENTS = '(background-image: linear-gradient(in oklab, red, red))'
const NO_TRANSLATE = 'not (translate: 0)'
const MOVE_VARS = { translate: '--vyasa-old-translate', rotate: '--vyasa-old-rotate', scale: '--vyasa-old-scale' } as const
const MOVE_TRANSFORM = `translate(var(${MOVE_VARS.translate})) rotate(var(${MOVE_VARS.rotate})) scale(var(${MOVE_VARS.scale}))`

function insideKeyframes(node: Parent | undefined): boolean {
  for (let n = node; n; n = n.parent) if (n.type === 'atrule' && /keyframes$/.test(n.name ?? '')) return true
  return false
}

/** Splits a CSS value at its top-level spaces: "calc(1px + 2px) 3px" → ["calc(1px + 2px)", "3px"]. */
function splitSpaces(value: string): string[] {
  const parts: string[] = []
  let depth = 0, cur = ''
  for (const ch of value.trim()) {
    if (ch === '(') depth++
    else if (ch === ')') depth--
    if (/\s/.test(ch) && depth === 0) { if (cur) parts.push(cur); cur = '' } else cur += ch
  }
  if (cur) parts.push(cur)
  return parts
}

/** ":where(.a>.b):not(#x)" → ".a>.b:not(#x)". Null when it can't be done safely. */
function withoutWhere(selector: string): string | null {
  if (/:is\(|-moz-any|:has\(/.test(selector)) return null
  let out = '', i = 0
  while (i < selector.length) {
    const at = selector.indexOf(':where(', i)
    if (at < 0) { out += selector.slice(i); break }
    out += selector.slice(i, at)
    let depth = 1, j = at + ':where('.length
    const start = j
    for (; j < selector.length && depth > 0; j++) {
      const ch = selector[j]
      if (ch === '(') depth++
      else if (ch === ')') depth--
      else if (ch === ',' && depth === 1) return null // a list inside :where() — leave it alone
    }
    if (depth !== 0) return null
    out += selector.slice(start, j - 1)
    i = j
  }
  return out
}

const SIDES = { inline: ['left', 'right'], block: ['top', 'bottom'] } as const

/** The plain form of a logical spacing property, or null when it isn't one. */
function physical(prop: string, value: string): { prop: string; value: string }[] | null {
  if (prop === 'inset') {
    const v = splitSpaces(value)
    if (v.length < 1 || v.length > 4) return null
    const [t, r = t, b = t, l = r] = v
    return [{ prop: 'top', value: t }, { prop: 'right', value: r }, { prop: 'bottom', value: b }, { prop: 'left', value: l }]
  }
  const m = /^(padding|margin|inset|border)-(inline|block)(?:-(start|end))?(?:-(width|style|color))?$/.exec(prop)
  if (!m) return null
  const [, base, axis, edge, kind] = m
  if ((base === 'border') !== Boolean(kind)) return null
  const name = (side: string) => (base === 'inset' ? side : base === 'border' ? `border-${side}-${kind}` : `${base}-${side}`)
  const [first, second] = SIDES[axis as keyof typeof SIDES]
  if (edge) return [{ prop: name(edge === 'start' ? first : second), value }]
  const v = splitSpaces(value)
  if (v.length < 1 || v.length > 2) return null
  return [{ prop: name(first), value: v[0] }, { prop: name(second), value: v[1] ?? v[0] }]
}

export const oldPhoneCss = {
  postcssPlugin: 'vyasa-old-phone-css',
  OnceExit(root: Root, { AtRule, Rule }: Helpers) {
    // 1. Starting values for Chrome before 85.
    root.walkAtRules('supports', rule => {
      const p = rule.params
      if (p.includes('-webkit-hyphens') && p.includes('margin-trim') && !p.includes('content-visibility')) {
        rule.params = `${p} or (not (content-visibility: auto))`
      }
    })
    // 3. Copies without :where() for old browsers (done before 2, so the copies get it too).
    const copies: [Rule, string][] = []
    root.walkRules(rule => {
      if (!rule.selector.includes(':where(')) return
      const plain = withoutWhere(rule.selector)
      if (plain) copies.push([rule, plain])
    })
    for (const [rule, plain] of copies) {
      const wrap = new AtRule({ name: 'supports', params: OLD_ONLY })
      wrap.append(rule.clone({ selector: plain }))
      rule.after(wrap)
    }
    // 2. Plain left/right/top/bottom just before each logical spacing property.
    root.walkDecls(decl => {
      const plain = physical(decl.prop, decl.value)
      if (plain) for (const p of plain) decl.cloneBefore(p)
    })
    // 4. Gradient direction without "in oklab" by default.
    const gradients: Decl[] = []
    root.walkDecls('--tw-gradient-position', decl => {
      if (/ in oklab$/.test(decl.value.trim()) && decl.parent?.type === 'rule' && decl.parent.selector) gradients.push(decl)
    })
    for (const decl of gradients) {
      const parent = decl.parent!
      const modern = new Rule({ selector: parent.selector! })
      modern.append(decl.clone({ value: decl.value }))
      const wrap = new AtRule({ name: 'supports', params: KNOWS_OKLAB_GRADIENTS })
      wrap.append(modern)
      parent.after(wrap)
      decl.value = decl.value.trim().replace(/ in oklab$/, '')
    }
    // 5. translate / scale / rotate as one transform, for old browsers only.
    const moves = new Map<Parent, { prop: string; value: string }[]>()
    root.walkDecls(decl => {
      if (!(decl.prop in MOVE_VARS) || decl.value.trim() === 'none') return
      const parent = decl.parent
      if (!parent || parent.type !== 'rule' || !parent.selector || insideKeyframes(parent)) return
      const prop = MOVE_VARS[decl.prop as keyof typeof MOVE_VARS]
      // "translate: 1px 2px" means translate(1px, 2px); the same for scale.
      const value = splitSpaces(decl.value).join(', ')
      moves.set(parent, [...(moves.get(parent) ?? []), { prop, value }])
    })
    for (const [parent, vars] of moves) {
      const old = new Rule({ selector: parent.selector! })
      old.append(...vars, { prop: 'transform', value: MOVE_TRANSFORM })
      const wrap = new AtRule({ name: 'supports', params: NO_TRANSLATE })
      wrap.append(old)
      parent.after(wrap)
    }
    if (moves.size) {
      // Each element starts with no movement, so it never takes on its parent's.
      const reset = new Rule({ selector: '*, ::before, ::after' })
      reset.append({ prop: MOVE_VARS.translate, value: '0' }, { prop: MOVE_VARS.rotate, value: '0deg' }, { prop: MOVE_VARS.scale, value: '1' })
      const wrap = new AtRule({ name: 'supports', params: NO_TRANSLATE })
      wrap.append(reset)
      root.prepend(wrap)
    }
  },
}
