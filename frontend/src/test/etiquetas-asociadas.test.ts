import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import { join } from "path"
import ts from "typescript"

/**
 * Una etiqueta que acompaña a un campo tiene que estar asociada a él.
 *
 * Sin `htmlFor` + `id`, el campo no tiene nombre para un lector de pantalla y
 * pulsar la etiqueta no lo enfoca. Pasó en todos los formularios (#272, #280):
 * a la vista no se nota.
 *
 * Mira el código y no el DOM por lo mismo que `botones-accesibles`: son más de
 * cien campos repartidos por pantallas que habría que montar una a una. Usa el
 * AST porque etiqueta y campo ocupan varias líneas. Que la asociación funcione
 * de verdad en el navegador lo comprueban los E2E.
 *
 * Solo ve los campos que comparten bloque con su etiqueta.
 */
const CAMPOS = new Set([
  "input", "textarea", "select", "Input", "Textarea", "SelectTrigger",
  "Checkbox", "Switch", "PopoverTrigger",
  // Componentes propios que llevan un campo dentro.
  "MoneyInput", "SocioSearchPicker",
])

type Apertura = ts.JsxOpeningElement | ts.JsxSelfClosingElement

function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return tsx(p)
    return n.endsWith(".tsx") && !n.endsWith(".test.tsx") ? [p] : []
  })
}

function aperturas(nodo: ts.Node): Apertura[] {
  const out: Apertura[] = []
  const visitar = (n: ts.Node) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) out.push(n)
    ts.forEachChild(n, visitar)
  }
  visitar(nodo)
  return out
}

const nombre = (a: Apertura) => a.tagName.getText()
const tieneCampo = (n: ts.Node) => aperturas(n).some((a) => CAMPOS.has(nombre(a)))

function atributo(a: Apertura, ...nombres: string[]): string | undefined {
  for (const p of a.attributes.properties) {
    if (ts.isJsxAttribute(p) && nombres.includes(p.name.getText())) {
      return p.initializer?.getText()
    }
  }
}

function analizar(fichero: string, fuente: string) {
  const sf = ts.createSourceFile(fichero, fuente, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const todas = aperturas(sf)
  const ids = new Set(todas.map((a) => atributo(a, "id", "inputId")).filter(Boolean))
  const problemas: string[] = []
  let asociadas = 0

  for (const a of todas) {
    if (!/^[Ll]abel$/.test(nombre(a))) continue
    const donde = `${fichero}:${sf.getLineAndCharacterOfPosition(a.getStart()).line + 1}`
    const destino = atributo(a, "htmlFor")
    if (destino) {
      if (ids.has(destino)) asociadas++
      else problemas.push(`${donde} htmlFor=${destino} no corresponde a ningún id`)
      continue
    }
    const elemento = ts.isJsxOpeningElement(a) ? a.parent : a
    if (tieneCampo(elemento)) continue // envuelve su campo: ya está asociada
    if (ts.isJsxElement(elemento.parent) && tieneCampo(elemento.parent)) {
      problemas.push(`${donde} sin htmlFor junto a un campo`)
    }
  }
  return { problemas, asociadas }
}

describe("etiquetas de los formularios", () => {
  const resultados = tsx("src").map((f) => analizar(f, readFileSync(f, "utf-8")))

  it("todas están asociadas a su campo", () => {
    const problemas = resultados.flatMap((r) => r.problemas)
    expect(problemas, `etiquetas sin asociar:\n${problemas.join("\n")}`).toEqual([])
  })

  it("el test encuentra etiquetas, no una lista vacía", () => {
    expect(resultados.reduce((n, r) => n + r.asociadas, 0)).toBeGreaterThan(150)
  })

  it.each([
    ["sin htmlFor", "<div><Label>A</Label><Input /></div>", 1],
    ["campo anidado", "<div><label>A</label><Select><SelectTrigger /></Select></div>", 1],
    ["htmlFor sin id", '<div><Label htmlFor="a">A</Label><Input id="b" /></div>', 1],
    ["asociada", '<div><Label htmlFor="a">A</Label><Input id="a" /></div>', 0],
    ["envuelve el campo", "<div><label><Checkbox /> A</label></div>", 0],
    ["rotula texto", "<div><label>A</label><p>b</p></div>", 0],
  ])("reconoce una etiqueta: %s", (_, jsx, esperados) => {
    expect(analizar("x.tsx", `const x = ${jsx}`).problemas).toHaveLength(esperados)
  })
})
