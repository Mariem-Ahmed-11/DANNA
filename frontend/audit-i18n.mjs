import fs from 'node:fs'
import path from 'node:path'
import { parse } from '@babel/parser'

const root = path.resolve('src')
const files = []
function walkDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkDir(full)
    else if (/\.(jsx?|mjs)$/.test(entry.name)) files.push(full)
  }
}
walkDir(root)

function parseFile(file) {
  const code = fs.readFileSync(file, 'utf8')
  return parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })
}

function staticKeyName(node) {
  if (!node) return null
  if (node.type === 'StringLiteral') return node.value
  if (node.type === 'Identifier') return node.name
  return null
}

const dictKeys = new Set()
for (const file of files.filter((f) => f.endsWith('i18n.jsx'))) {
  const ast = parseFile(file)
  ;(function walk(node) {
    if (!node || typeof node !== 'object') return
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier'
      && /arabic/i.test(node.id.name)
      && node.init?.type === 'ObjectExpression') {
      for (const prop of node.init.properties) {
        if (prop.type === 'ObjectProperty') {
          const key = staticKeyName(prop.key)
          if (key) dictKeys.add(key)
        }
      }
    }
    for (const key of Object.keys(node)) {
      if (['loc', 'start', 'end', 'extra'].includes(key)) continue
      const value = node[key]
      if (Array.isArray(value)) value.forEach(walk)
      else if (value && typeof value === 'object' && value.type) walk(value)
    }
  })(ast)
}

const visibleAttrs = new Set([
  'alt', 'aria-label', 'placeholder', 'title', 'label', 'message',
  'emptyLabel', 'emptyMessage', 'description', 'heading', 'text',
  'confirmLabel', 'cancelLabel', 'submitLabel',
])

function hasLetters(value) {
  return /[A-Za-z\u0600-\u06FF]/.test(value)
}

function clean(value) {
  return value.replace(/\s+/g, ' ').trim()
}

function addCandidate(list, value, file, node, kind) {
  if (typeof value !== 'string') return
  const cleaned = clean(value)
  if (!cleaned || !hasLetters(cleaned)) return
  if (cleaned.length > 700) return
  list.push({
    value: cleaned,
    file: path.relative(root, file),
    line: node.loc?.start.line ?? 0,
    kind,
  })
}

function collectStringLiterals(node, out) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'StringLiteral') out.push(node)
  if (node.type === 'TemplateLiteral') {
    for (const quasi of node.quasis) out.push({ type: 'StringLiteral', value: quasi.value.cooked ?? quasi.value.raw, loc: quasi.loc })
  }
  for (const key of Object.keys(node)) {
    if (['loc', 'start', 'end', 'extra'].includes(key)) continue
    const value = node[key]
    if (Array.isArray(value)) value.forEach((child) => collectStringLiterals(child, out))
    else if (value && typeof value === 'object' && value.type) collectStringLiterals(value, out)
  }
}

const candidates = []
const allLiterals = []
const arabicSource = []
for (const file of files) {
  if (file.endsWith('i18n.jsx')) continue
  const ast = parseFile(file)
  ;(function walk(node) {
    if (!node || typeof node !== 'object') return

    if (node.type === 'JSXText') {
      addCandidate(candidates, node.value, file, node, 'jsx-text')
    }

    if (node.type === 'JSXAttribute') {
      const name = staticKeyName(node.name)
      if (visibleAttrs.has(name)) {
        if (node.value?.type === 'StringLiteral') {
          addCandidate(candidates, node.value.value, file, node.value, `attr:${name}`)
        } else if (node.value?.type === 'JSXExpressionContainer') {
          const literals = []
          collectStringLiterals(node.value.expression, literals)
          for (const lit of literals) addCandidate(candidates, lit.value, file, lit, `attr:${name}`)
        }
      }
    }

    if (node.type === 'CallExpression') {
      const callee = node.callee
      const calleeName = callee?.type === 'Identifier'
        ? callee.name
        : callee?.type === 'MemberExpression' && callee.property?.type === 'Identifier'
          ? callee.property.name
          : ''
      const isT = calleeName === 't'
      const isSetter = /^set[A-Z].*(Error|Message|Success|Info|Feedback|Notice|Warning|Status)$/.test(calleeName)
      const isAlert = ['alert', 'confirm'].includes(calleeName)
      if (isT || isSetter || isAlert || calleeName === 'push' || calleeName === 'String' || calleeName === 'Error') {
        const literals = []
        for (const arg of node.arguments) collectStringLiterals(arg, literals)
        for (const lit of literals) addCandidate(candidates, lit.value, file, lit, isT ? 't' : `call:${calleeName}`)
      }
    }

    if (node.type === 'NewExpression' && node.callee?.type === 'Identifier' && node.callee.name === 'Error') {
      const literals = []
      for (const arg of node.arguments) collectStringLiterals(arg, literals)
      for (const lit of literals) addCandidate(candidates, lit.value, file, lit, 'new-error')
    }

    if (node.type === 'ObjectProperty') {
      const key = staticKeyName(node.key)
      if (['label', 'title', 'message', 'description', 'placeholder', 'meta', 'text', 'empty', 'name', 'success', 'error', 'note'].includes(key)
        && node.value?.type === 'StringLiteral') {
        addCandidate(candidates, node.value.value, file, node.value, `object:${key}`)
      }
    }

    if (node.type === 'ArrayExpression') {
      for (const element of node.elements) {
        if (element?.type === 'StringLiteral') addCandidate(candidates, element.value, file, element, 'array')
      }
    }

    if (node.type === 'StringLiteral' || node.type === 'TemplateElement') {
      const value = node.type === 'StringLiteral' ? node.value : (node.value.cooked ?? node.value.raw)
      if (/[\u0600-\u06FF]/.test(value)) {
        arabicSource.push({ value, file: path.relative(root, file), line: node.loc?.start.line ?? 0 })
      }
    }

    if (node.type === 'StringLiteral' || node.type === 'JSXText') {
      const value = node.type === 'StringLiteral' ? node.value : node.value
      if (typeof value === 'string' && /^[A-Z][^.!?]{2,120}[.!?]?$/.test(value.trim()) && value.includes(' ')) {
        allLiterals.push({ value: clean(value), file: path.relative(root, file), line: node.loc?.start.line ?? 0 })
      }
    }

    for (const key of Object.keys(node)) {
      if (['loc', 'start', 'end', 'extra'].includes(key)) continue
      const value = node[key]
      if (Array.isArray(value)) value.forEach((child) => walk(child))
      else if (value && typeof value === 'object' && value.type) walk(value)
    }
  })(ast)
}

function translateTemplate(value, map) {
  for (const source of map) {
    if (!source.includes('{')) continue
    const patternSource = source
      .split(/(\{\w+\})/)
      .map((part) => /^\{\w+\}$/.test(part)
        ? '(.+?)'
        : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('')
    if (new RegExp(`^${patternSource}$`).test(value)) return true
  }
  return false
}

function isTechnical(v) {
  if (/^(https?:|mailto:|tel:|\/|#|\.|@|[a-z]+:\/\/)/.test(v)) return true
  if (/^[a-z0-9_\-.:/]+$/.test(v) && !v.includes(' ')) return true
  if (/^[A-Z0-9_]+$/.test(v) && !v.includes(' ')) return true
  if (/^[\d\s.,:%+\-–—/()\\]+$/.test(v)) return true
  if (/\.(jsx?|css|json|svg|png|jpe?g|webp|php|html)$/i.test(v)) return true
  if (/^(GET|POST|PATCH|PUT|DELETE|Content-Type|application\/json)$/i.test(v)) return true
  return false
}

function reportFor(list) {
  const missing = []
  const seen = new Set()
  for (const candidate of list) {
    if (isTechnical(candidate.value)) continue
    if (dictKeys.has(candidate.value) || translateTemplate(candidate.value, dictKeys)) continue
    const key = `${candidate.value}|${candidate.file}|${candidate.line}`
    if (seen.has(key)) continue
    seen.add(key)
    missing.push(candidate)
  }
  missing.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
  return missing
}

const report = reportFor(candidates)
const broad = reportFor(allLiterals)
fs.writeFileSync('i18n-audit.json', JSON.stringify({ dictSize: dictKeys.size, candidates: candidates.length, missing: report, broad, arabicSource }, null, 2))
console.log(`dictionary keys: ${dictKeys.size}`)
console.log(`targeted candidates: ${candidates.length}`)
console.log(`targeted missing: ${report.length}`)
console.log(`broad UI-like literals: ${allLiterals.length}`)
console.log(`broad missing: ${broad.length}`)
console.log('\n--- TARGETED MISSING ---')
for (const entry of report) {
  console.log(`${entry.file}:${entry.line} [${entry.kind}] ${JSON.stringify(entry.value)}`)
}
console.log('\n--- BROAD MISSING (not already targeted) ---')
const targeted = new Set(report.map((e) => `${e.value}|${e.file}|${e.line}`))
for (const entry of broad) {
  if (targeted.has(`${entry.value}|${entry.file}|${entry.line}`)) continue
  console.log(`${entry.file}:${entry.line} ${JSON.stringify(entry.value)}`)
}
console.log(`\nArabic source strings outside i18n: ${arabicSource.length}`)
for (const entry of arabicSource) {
  console.log(`${entry.file}:${entry.line} ${JSON.stringify(entry.value)}`)
}
