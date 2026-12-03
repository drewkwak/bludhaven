// Spanish copy of the myth checks (myth.server.ts), the same shape and the same figures. A test holds
// the two together: every number in the English appears in the Spanish.
import type { MythStudy } from "./myth.server";

export const MYTH_STUDIES_ES: MythStudy[] = [
  {
    kind: "myth",
    slug: "is-greenpoint-toxic",
    approved: true,
    kicker: "Estudio · Greenpoint, Brooklyn · Registros hasta 2025",
    figure: "31%",
    figureNote:
      "de las viviendas de Greenpoint están en lotes que la ciudad marcó por contaminación pasada, la proporción más alta de Nueva York",
    title:
      "El suelo de Greenpoint está contaminado en algunas partes. El agua de la llave no lo está, y la mayoría de sus edificios nuevos se limpiaron antes de que alguien se mudara.",
    lede: "Lo del relleno sanitario es casi todo un mito, y el agua de la llave es la misma que en el resto de la ciudad. El derrame de petróleo, la mancha de solventes y el canal sí son reales, y afectan sobre todo a quienes viven en sótanos y primeros pisos de unas pocas cuadras cerca de Kingsland Avenue y el canal. El riesgo de agua que la mayoría de los inquilinos debe tener en cuenta son las inundaciones: una de cada cinco viviendas de Greenpoint está en zona inundable, cinco veces la proporción de la ciudad.",
    claims: [
      {
        claim: "Lo construyeron sobre un relleno sanitario.",
        verdict: "mostly myth",
        answer:
          "Greenpoint nunca fue un basurero. Sus orillas son terreno ganado al agua: desde la década de 1850, los constructores aplanaron una loma de arena y rellenaron la marisma y la orilla al oeste de West Street, como se hizo en casi toda la costa de la ciudad. Lo que ensució el suelo vino después: unos 150 años de industria. Para 1875, unas cincuenta refinerías de petróleo bordeaban Newtown Creek y el East River, con fundiciones, plantas químicas y fábricas de vidrio y pintura detrás.",
        evidence:
          "Revisión ambiental de Planificación Urbana de 2005 para la rezonificación (capítulo de historia y geología).",
      },
      {
        claim: "El agua de la llave es tóxica.",
        verdict: "myth",
        answer:
          "Greenpoint toma la misma agua de los embalses del norte del estado que el resto de la ciudad. Nadie toma el agua subterránea contaminada que hay bajo partes del barrio. Las llamadas al 311 por agua potable en Greenpoint suman 0.14 al año por cada 1,000 viviendas, casi el doble de lo típico en la ciudad (0.08) y el puesto 34 de 197 barrios, pero eso equivale a 11 llamadas en tres años. En un edificio viejo, lo que hay que revisar son las tuberías de adentro, como en cualquier parte.",
        evidence: "Solicitudes al 311 por agua potable, 2023 a 2025, por vivienda.",
      },
      {
        claim: "El suelo de abajo está contaminado.",
        verdict: "true",
        answer:
          "En algunas partes, sí. Bajo el lado este está uno de los mayores derrames de petróleo del país, calculado en 17 a 30 millones de galones de las viejas refinerías; desde que empezó la limpieza se han bombeado más de 13 millones de galones, y sigue en marcha. Una segunda mancha de solventes de tintorerías y talleres de metal (PCE y TCE) se extiende desde los alrededores de Meeker Avenue, y la EPA la declaró sitio Superfund en 2022. El código postal 11222 tiene 63 sitios estatales de limpieza, solo por detrás del 11101 de Long Island City, y 6 de los 49 sitios de la ciudad que el estado considera una amenaza significativa para la salud.",
        evidence: "Sitios de remediación del NYS DEC; informe de avance de ExxonMobil de 2026 al DEC; EPA.",
      },
      {
        claim: "El canal es tóxico.",
        verdict: "true",
        answer:
          "Newtown Creek es un sitio Superfund federal desde 2010, por los PCB, metales, pesticidas y petróleo del lodo del fondo, y diez tubos de desbordamiento del alcantarillado descargan en él cuando llueve. Después de la lluvia, el 83% de las muestras de verano de la ciudad en su peor estación supera el límite de bacterias para bañarse sin riesgo; en días secos, una cuarta parte. En el fondo, el oxígeno queda por debajo de lo que necesitan los peces en el 41% de las muestras de verano, lo peor de las 55 estaciones del puerto que lo miden. No te bañes ahí ni te comas lo que pesques. Vivir cerca es otra cosa: el lodo se queda en el canal.",
        evidence: "Calidad del agua del puerto del DEP, mayo a octubre de 2021 a 2025; desagües del DEP; EPA.",
      },
      {
        claim: "El aire es malo.",
        verdict: "partly true",
        answer:
          "Algo peor de lo típico, más por el tráfico que por las fábricas. Las partículas finas en Greenpoint y Williamsburg promedian 7.2 microgramos por metro cúbico, frente a una mediana de la ciudad de 6.5 (puesto 8 de 59 distritos comunitarios, por debajo del límite federal de 9). El hollín de los camiones diésel es el 3.º más alto de la ciudad. Greenpoint registra unas tres veces más quejas al 311 por el aire que lo típico, sobre todo por olores. Pero las visitas de adultos a emergencias por asma están por debajo de la mediana de la ciudad: puesto 119 de 188 barrios.",
        evidence:
          "Encuesta Comunitaria del Aire de NYC 2025; solicitudes al 311 por calidad del aire; Portal de Datos de Medio Ambiente y Salud.",
      },
      {
        claim: "El nivel del agua lo hace peligroso.",
        verdict: "partly true",
        answer:
          "No el agua subterránea, que nadie toma: las inundaciones. El 19% de las viviendas de Greenpoint está dentro de la zona inundable de 100 años de FEMA, frente al 4% de la ciudad. Junto al canal, el agua de una inundación puede arrastrar aguas residuales desbordadas. Si rentas un sótano o un primer piso cerca del agua, este es el riesgo que debes tener en cuenta.",
        evidence: "Mapa de riesgo de inundación de FEMA, viviendas según PLUTO.",
        see: { href: "/s/greenpoint-flood", label: "Mira cómo sube el agua, edificio por edificio" },
      },
    ],
    measures: {
      title: "Greenpoint frente a 197 barrios",
      body: "Cada fila tiene la cifra de Greenpoint, la del barrio típico (la mediana) y el puesto de Greenpoint, donde 1 es el más alto. Las quejas son el promedio anual de 2023 a 2025 por cada 1,000 viviendas, en barrios con al menos 2,000 viviendas.",
      rows: [
        {
          label: "Viviendas en lotes marcados por materiales peligrosos",
          place: 30.8,
          typical: 0.6,
          unit: "%",
          rank: 1,
          of: 197,
          note: "El 95% en edificios construidos después de 2005",
        },
        {
          label: "Viviendas en la zona inundable de 100 años",
          place: 18.6,
          typical: 3.7,
          unit: "%",
          note: "Aquí lo típico es la proporción de toda la ciudad",
        },
        {
          label: "Quejas al 311 por materiales peligrosos",
          place: 1.88,
          typical: 0.45,
          unit: "",
          rank: 3,
          of: 197,
          note: "Derrames, vapores, barriles",
        },
        {
          label: "Quejas al 311 por desechos industriales",
          place: 0.71,
          typical: 0.2,
          unit: "",
          rank: 5,
          of: 197,
          note: "",
        },
        {
          label: "Quejas al 311 por calidad del aire",
          place: 5.29,
          typical: 1.59,
          unit: "",
          rank: 6,
          of: 197,
          note: "Sobre todo olores",
        },
        {
          label: "Quejas al 311 por agua del puerto y estanques",
          place: 0.77,
          typical: 0.3,
          unit: "",
          rank: 6,
          of: 197,
          note: "Manchas y olores en el canal",
        },
        {
          label: "Quejas al 311 por agua potable",
          place: 0.14,
          typical: 0.08,
          unit: "",
          rank: 34,
          of: 197,
          note: "Entre la quinta parte con más quejas, pero solo 11 llamadas en tres años",
        },
        {
          label: "Quejas al 311 por aire en interiores",
          place: 2.32,
          typical: 1.88,
          unit: "",
          rank: 71,
          of: 197,
          note: "Más o menos lo típico",
        },
      ],
    },
    blocks: {
      title: "Qué significa en tu cuadra",
      body: "La contaminación no está repartida por igual. Dónde vives, y en qué piso, decide cuánto te toca. Las proporciones se calculan sobre las 26,000 viviendas de Greenpoint.",
      rows: [
        {
          where: "Un edificio nuevo en un antiguo lote de fábrica o frente al agua",
          share: "Unas 3 de cada 10 viviendas",
          means:
            "El lote tiene una designación (E) por materiales peligrosos, así que la Oficina de Remediación Ambiental de la ciudad tuvo que aprobar un plan de limpieza antes de que el edificio recibiera permisos, y dar por terminada la limpieza antes de que la gente se mudara. Es el suelo más limpio de Greenpoint precisamente porque lo revisaron.",
          todo: "Pídele al dueño el Aviso de Conformidad (Notice of Satisfaction) de la OER para el lote; es un documento público.",
        },
        {
          where: "Cerca de Meeker Avenue, al este de McGuinness y a lo largo de Kingsland Avenue",
          share: "La zona de la mancha de solventes",
          means:
            "Los vapores de solventes del agua subterránea pueden filtrarse por las grietas a sótanos y primeros pisos. La EPA ha tomado muestras en unas tres docenas de edificios y planea instalar ventiladores bajo el piso (despresurización bajo losa) en hasta 100. Los pisos de arriba están mucho menos expuestos.",
          todo: "Pregunta si la EPA o el estado tomaron muestras en el edificio, o si tiene un sistema contra vapores. Las muestras no le cuestan nada al dueño.",
        },
        {
          where: "A menos de dos cuadras de un sitio estatal de limpieza abierto",
          share: "Cerca de 1 de cada 4 viviendas",
          means:
            "En estos sitios, el riesgo es sobre todo para quien excava, no para quien vive cerca. Muchos son antiguas tintorerías, fundiciones y talleres de galvanoplastia del lado este, además del derrame de petróleo alrededor de Kingsland Avenue y el canal.",
          todo: "Busca el sitio en el mapa DECinfo Locator del estado para ver qué encontraron y qué están haciendo.",
        },
        {
          where: "Un sótano o primer piso cerca del canal o del East River",
          share: "Cerca de 1 de cada 5 viviendas en la zona inundable",
          means:
            "Este es el riesgo que con más probabilidad te va a tocar: agua dentro del apartamento y, cerca del canal, aguas residuales en esa agua.",
          todo: "La ley de Nueva York obliga al dueño a decirte en el contrato si el apartamento está en zona inundable y si se ha inundado antes. El seguro de inquilino no cubre inundaciones; el seguro contra inundaciones para tus pertenencias es aparte.",
        },
        {
          where: "Una casa adosada vieja o un edificio sin ascensor",
          share: "Casi todo el lado oeste",
          means:
            "La exposición más común es la pintura con plomo, no la industria. De 188 barrios, Greenpoint tuvo la 11.ª tasa más alta de niños pequeños con niveles elevados de plomo en la sangre (2011 a 2015), y es el 4.º con más quejas por plomo por vivienda.",
          todo: "Si vive contigo un niño menor de 6 años, el dueño tiene que revisar cada año si hay pintura con plomo. Si no lo hace, llama al 311.",
        },
      ],
    },
    history: {
      title: "Cómo llegó a esto",
      rows: [
        {
          when: "1855 a 1868",
          what: "Se rellena la orilla al oeste de West Street; después le toca a la marisma del noreste.",
        },
        {
          when: "1875",
          what: "Unas cincuenta refinerías de petróleo operan a lo largo de Newtown Creek y el East River.",
        },
        {
          when: "1978",
          what: "Una patrulla de la Guardia Costera ve petróleo filtrándose al canal, la primera señal del derrame subterráneo.",
        },
        {
          when: "2005",
          what: "La costa se rezonifica para vivienda; cientos de lotes reciben designaciones (E) que exigen limpieza antes de construir.",
        },
        { when: "2010", what: "Newtown Creek pasa a ser un sitio Superfund federal." },
        { when: "2022", what: "La mancha de solventes de Meeker Avenue entra en la lista Superfund." },
        {
          when: "2024",
          what: "La EPA se decide por sistemas contra vapores para los edificios sobre la mancha; el petróleo se sigue bombeando.",
        },
      ],
    },
    sure: "Cada afirmación se compara con un registro que se lleva para otro fin, así que ninguno está hecho para que Greenpoint se vea mal o bien. La cifra de lotes marcados viene de la propia lista de designaciones (E) de la ciudad, cruzada con cada lote.",
    notShown:
      "Nada de esto mide lo que alguien respiró o tomó. El 311 cuenta lo que la gente notó y reportó, y unas pocas personas que llaman mucho pueden subir la tasa de un barrio. La lista (E) dice que había que revisar un lote, no que hoy esté contaminado. Los contornos de la mancha y del derrame son aproximados; los mapas de las propias agencias son la referencia. Las cifras de plomo en la sangre de los niños son de 2011 a 2015, las más recientes por barrio.",
    method: [
      "Las viviendas son las unidades residenciales del archivo de lotes de la ciudad (PLUTO), ubicadas en los barrios de 2020 (NTA) según dónde está cada lote. Los barrios con menos de 2,000 viviendas quedan fuera de los puestos.",
      "Las solicitudes al 311 de 2023 a 2025 se cuentan por tipo y por barrio y se dividen entre las viviendas. El tipo de queja por el aire incluye los olores; el agua del puerto es el tipo Calidad del Agua.",
      "Las designaciones (E) vienen de la lista de Planificación Urbana, cruzada con los lotes. Un lote cuenta como marcado por materiales peligrosos cuando su designación incluye ese requisito. El 95% de las viviendas en estos lotes están en edificios construidos en 2006 o después, tras la rezonificación de 2005, cuando la limpieza tenía que aprobarse antes de que la gente se mudara.",
      "Los sitios estatales de limpieza son todos los sitios de la base de datos de remediación del estado por código postal, en todos los programas (Superfund estatal, Limpieza de Terrenos Abandonados, Limpieza Voluntaria, Restauración Ambiental y sitios de derrames). Los sitios abiertos son los que figuran como activos, potenciales o de clase 2 o 4. Dos cuadras son 660 pies desde el punto del sitio.",
      "El agua del puerto es el muestreo de verano del DEP (mayo a octubre, 2021 a 2025). El límite de bacterias es 130 enterococos por cada 100 ml, el estándar federal de playas para una sola muestra; poco oxígeno es menos de 3 miligramos por litro en el fondo.",
      "El aire es el promedio anual de 2025 de la Encuesta Comunitaria del Aire de NYC por distrito comunitario. La zona inundable es el área con 1% de probabilidad anual de FEMA.",
    ],
    sources: [
      {
        name: "Datos Abiertos de NYC",
        note: "Solicitudes al 311 (erm2-nwe9), Designaciones E (hxm3-23vy), PLUTO (64uk-42ks), Calidad del Agua del Puerto (5uug-f49n), Desagües de la Ciudad (8rjn-kpsh).",
      },
      { name: "Datos Abiertos del Estado de Nueva York", note: "Sitios de Remediación Ambiental (c6ci-rzpg)." },
      {
        name: "Portal de Datos de Medio Ambiente y Salud de NYC",
        note: "Partículas finas, carbono negro y dióxido de nitrógeno por distrito comunitario; visitas a emergencias por asma y plomo en la sangre de niños por barrio.",
      },
      {
        name: "Capa Nacional de Riesgo de Inundación de FEMA",
        note: "Zona inundable con 1% de probabilidad anual, Ciudad de Nueva York.",
      },
      {
        name: "EPA de EE. UU. y NYS DEC",
        note: "Expedientes de Newtown Creek (incluido en 2010) y de la mancha de Meeker Avenue (incluida en 2022); informe de avance de 2026 de ExxonMobil sobre la remediación en Greenpoint.",
      },
    ],
    date: "2026-11-30",
  },
];
