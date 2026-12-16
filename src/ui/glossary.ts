// The trade words the app explains on tap, in the person's language. The source is docs/carpinteria/glosario.md: change it there first.

export interface Term {
  name: string
  meaning: string
  note?: string
}

export const TERMS = {
  trim: {
    name: 'Refilado',
    meaning: 'Quitar el canto de fábrica (golpeado, no escuadrado) de la hoja antes de dimensionar. Al planear el acomodo se descuentan unos 15 mm por lado.',
    note: 'La hoja útil es menor que la nominal.',
  },
  kerf: {
    name: 'Corte',
    meaning: 'Lo que se come la sierra en cada corte: 3–4 mm; para planear se usan 4 mm.',
    note: 'Si no se descuenta, la última pieza de la tira sale corta.',
  },
  clearance: {
    name: 'Holgura',
    meaning: 'Espacio que se deja a propósito para que algo se mueva o entre. En el acomodo de corte son unos 2 mm por pieza.',
    note: '«Tolerancia» es cuánto puede variar una medida, no un espacio.',
  },
  saveMaterial: {
    name: 'Ahorrar material',
    meaning: 'Busca otra combinación de lo que no fijaste para que las piezas quepan en menos hojas de triplay.',
    note: 'Lo fijado con candado no se toca, y nada cambia hasta que eliges una opción y la aplicas.',
  },
  face: { name: 'Cara', meaning: 'Cada una de las dos superficies grandes de un tablero. La cara buena va hacia afuera.' },
  edge: { name: 'Canto', meaning: 'Borde angosto de un tablero; en triplay deja ver las capas.' },
  arris: { name: 'Arista', meaning: 'Línea donde se juntan cara y canto. Se «matan» (redondean o biselan) con lija.' },
  easedEdge: {
    name: 'Matar arista a mano',
    meaning: 'Redondear la arista unos 1 mm con taco de lija 120 → 180.',
    note: 'Lo mínimo en todo canto que se ve: evita astillas y que el barniz se adelgace en la arista.',
  },
  roundover: {
    name: 'Redondeo',
    meaning: 'Arista redondeada en un cuarto de círculo, con router y broca de redondeo con balero o, si es chico, con lija; se nombra por su radio (3 mm, 6 mm).',
    note: 'En pino de 18 mm, uno de 6 mm deja a la vista 2–3 capas.',
  },
  chamfer: {
    name: 'Chaflán',
    meaning: 'Corte plano e inclinado que sustituye la arista, casi siempre a 45°; con broca de chaflán con balero, cepillo o lija.',
    note: 'En triplay muestra franjas rectas de capas.',
  },
  apron: { name: 'Faldón', meaning: 'Tablero vertical bajo la cubierta que une las patas (mesas, escritorios, bancos) y rigidiza.', note: 'No es el zoclo: el faldón va arriba, bajo la cubierta; el zoclo, abajo.' },
  kick: { name: 'Zoclo', meaning: 'Tira al frente y abajo que levanta el cuerpo del suelo, protege de golpes y humedad y oculta patas. A menudo va remetido.' },
  stretcher: { name: 'Travesaño', meaning: 'Tira horizontal angosta que une los laterales (arriba al frente, arriba atrás o abajo) en lugar de un techo o piso completo.' },
  subfront: { name: 'Contrafrente', meaning: 'Tablero de la caja del cajón que queda detrás del frente visible; el frente se atornilla desde adentro a él.' },
  banding: { name: 'Cubrecanto', meaning: 'Tira delgada que tapa el canto del tablero. En triplay, de chapa de madera.' },
  plywood: {
    name: 'Triplay',
    meaning: 'Tablero de chapas delgadas de madera pegadas con la fibra cruzada. La hoja estándar mide 1220 × 2440 mm.',
    note: '«Triplay» no quiere decir 3 capas: el de 18 mm tiene más.',
  },
  assembly: {
    name: 'Armado',
    meaning: 'Cómo se unen las piezas del mueble: fijo, pegado y atornillado, que ya no se desarma; o desarmable, con pernos o minifix, para moverlo por partes.',
  },
  waste: {
    name: 'Desperdicio',
    meaning: 'Lo que se pierde de la hoja: el refilado, el ancho de cada corte y los pedazos que no alcanzan para otra pieza.',
    note: 'El sobrante a veces sirve para piezas chicas o refuerzos.',
  },
  camLock: { name: 'Minifix', meaning: 'Herraje de excéntrica y perno; une y se desarma.' },
} as const satisfies Record<string, Term>

export type TermKey = keyof typeof TERMS
