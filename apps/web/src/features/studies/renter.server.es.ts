// Spanish copy of the renter studies (renter.server.ts), the same shape and the same figures. A test
// holds the two together: every number in the English appears in the Spanish. Neighborhood names stay
// as New Yorkers write them.
import type { MythStudy } from "./myth.server";

export const RENTER_STUDIES_ES: MythStudy[] = [
  {
    kind: "myth",
    slug: "you-might-be-rent-stabilized",
    approved: true,
    crumb: "Estudio",
    kicker: "Estudio · Toda la ciudad · Facturas de impuestos 2007 a 2024",
    figure: "51%",
    figureNote:
      "de los apartamentos en edificios de renta construidos en Nueva York desde 2005 son de renta estabilizada, según las facturas de impuestos de la ciudad de 2024",
    title:
      "Renta estabilizada no quiere decir edificio viejo: la mitad de los apartamentos en los edificios de renta más nuevos son estabilizados.",
    lede: "Desde 2007, los edificios construidos a partir de 2005 sumaron unos 180,000 apartamentos de renta estabilizada. Muchos están en torres nuevas de Long Island City, Williamsburg, Mott Haven y Downtown Brooklyn; los edificios nuevos suelen estabilizar apartamentos a cambio de una exención de impuestos como la 421-a. Los edificios más viejos perdieron unos 64,000, tres cuartas partes en Manhattan, sobre todo en el Upper East Side y el Upper West Side. Si rentas en un edificio construido desde 2005, es muy posible que tu apartamento sea estabilizado, lo que limita cuánto te pueden subir la renta al renovar. Así puedes averiguarlo.",
    claims: [
      {
        claim: "Los apartamentos de renta estabilizada están en edificios viejos.",
        verdict: "partly true",
        answer:
          "La mayoría todavía sí: 4 de cada 5 de los 994,000 apartamentos estabilizados de la ciudad en las facturas de 2024 están en edificios construidos antes de 2005. Pero 1 de cada 5 (201,000) ya está en edificios construidos desde 2005, frente a 1 de cada 40 en las facturas de 2007 (22,000).",
        evidence:
          "Facturas del impuesto a la propiedad del DOF, cantidad de unidades de renta estabilizada, 2007 y 2024, cruzadas con el año de construcción de PLUTO.",
      },
      {
        claim: "Un edificio de lujo no puede ser de renta estabilizada.",
        verdict: "myth",
        answer:
          "De los 5,465 edificios de renta con 6 o más viviendas construidos desde 2005, 3,360 (61%) declaran apartamentos estabilizados en su factura de impuestos de 2024, y esos apartamentos son la mitad de todas sus viviendas. En los complejos nuevos grandes muchas veces son todos: 2 North 6th Street, frente al agua en Williamsburg, declara sus 554 viviendas como estabilizadas.",
        evidence:
          "Facturas de impuestos del DOF de 2024; clase de edificio, viviendas y año de construcción de PLUTO. Se excluyen los edificios de condominios.",
        see: { href: "/b/3023240030", label: "Mira la cifra de 2 North 6th Street en su factura de impuestos" },
      },
      {
        claim: "La renta estabilizada está desapareciendo.",
        verdict: "partly true",
        answer:
          "En toda la ciudad, la cantidad subió un 13% (de 879,000 a 994,000 en las facturas de 2007 y 2024), todo por los edificios nuevos. Los edificios más viejos perdieron cerca del 7%, y el Upper East Side el 39%; Yorkville (6,279 menos) y el Upper West Side (Central) (5,522 menos) son los barrios que más perdieron.",
        evidence: "Facturas de impuestos del DOF de 2007 y 2024, por barrio de 2020.",
      },
      {
        claim: "Una vez que un apartamento es estabilizado, se queda así.",
        verdict: "partly true",
        answer:
          "Desde que la ley de renta de 2019 cerró las viejas vías de salida (una renta alta al quedar vacío, un ingreso alto), esto es casi cierto para la mayoría de los apartamentos. La excepción son los apartamentos estabilizados solo por una exención de impuestos: de 373 edificios construidos de 1974 a 2004 que declaraban 20 o más en 2007, 54 (6,467 apartamentos) ya no declaraban ninguno en 2024; 16 de ellos, unos 800 apartamentos, todavía declaraban algunos en 2019.",
        evidence:
          "Facturas de impuestos del DOF de 2007 y 2024; Ley de Estabilidad de la Vivienda y Protección del Inquilino de 2019. Las facturas no dicen por qué bajó una cifra; que se venza una exención de impuestos es una razón común, y la conversión a condominio es otra.",
      },
    ],
    measures: {
      title: "Dónde aparecieron y desaparecieron los apartamentos estabilizados",
      body: "La proporción de viviendas de renta estabilizada en las facturas de 2024, la proporción del barrio mediano y el puesto entre 197 barrios con al menos 2,000 viviendas (1 es la proporción más alta). La nota da las cifras de 2007 y 2024.",
      rowHead: "Lugar",
      cols: ["Proporción", "Mediana", "Puesto"],
      rows: [
        {
          label: "Long Island City-Hunters Point",
          place: 43.0,
          typical: 21.46,
          unit: "%",
          rank: 35,
          of: 197,
          note: "927 en 2007, 13,124 en 2024; el 87% en edificios construidos desde 2005",
        },
        {
          label: "Mott Haven-Port Morris",
          place: 42.2,
          typical: 21.46,
          unit: "%",
          rank: 36,
          of: 197,
          note: "De 4,300 a 11,489; el 52% en edificios construidos desde 2005",
        },
        {
          label: "Williamsburg",
          place: 39.9,
          typical: 21.46,
          unit: "%",
          rank: 39,
          of: 197,
          note: "De 5,450 a 13,780; el 62% en edificios construidos desde 2005",
        },
        {
          label: "Bushwick (West)",
          place: 37.8,
          typical: 21.46,
          unit: "%",
          rank: 41,
          of: 197,
          note: "De 7,058 a 9,056",
        },
        {
          label: "Chelsea-Hudson Yards",
          place: 33.4,
          typical: 21.46,
          unit: "%",
          rank: 53,
          of: 197,
          note: "De 10,587 a 16,007",
        },
        {
          label: "Downtown Brooklyn-DUMBO-Boerum Hill",
          place: 31.1,
          typical: 21.46,
          unit: "%",
          rank: 62,
          of: 197,
          note: "De 2,090 a 9,074; el 78% en edificios construidos desde 2005",
        },
        { label: "East Village", place: 23.0, typical: 21.46, unit: "%", rank: 89, of: 197, note: "De 12,786 a 9,274" },
        {
          label: "Upper West Side (Central)",
          place: 21.3,
          typical: 21.46,
          unit: "%",
          rank: 102,
          of: 197,
          note: "De 18,296 a 12,774, la segunda mayor pérdida",
        },
        {
          label: "Upper East Side-Yorkville",
          place: 14.3,
          typical: 21.46,
          unit: "%",
          rank: 132,
          of: 197,
          note: "De 13,561 a 7,282, la mayor pérdida de la ciudad",
        },
        {
          label: "East Midtown-Turtle Bay",
          place: 10.1,
          typical: 21.46,
          unit: "%",
          rank: 146,
          of: 197,
          note: "De 5,716 a 3,443",
        },
      ],
    },
    lookup: { href: "/", label: "Busca tu edificio" },
    blocks: {
      title: "Qué significa para ti",
      body: "La estabilización limita el aumento de tu renta en cada renovación a lo que fija cada año la Junta de Directrices de Renta (Rent Guidelines Board) de la ciudad, y te da derecho a renovar. La mayoría de los apartamentos en edificios de 6 o más viviendas construidos antes de 1974 están cubiertos, salvo que se hayan desregulado antes de 2019. Los edificios más nuevos por lo general solo están cubiertos si recibieron una exención de impuestos como la 421-a.",
      rows: [
        {
          where: "Rentas en un edificio construido desde 2005",
          share: "Cerca de la mitad de estos apartamentos",
          means:
            "La mayoría de los edificios de renta nuevos que recibieron la exención 421-a tuvieron que registrar algunos o todos sus apartamentos como estabilizados. La renta que piden puede parecerse a la de cualquier otro edificio nuevo, así que muchos inquilinos ni piensan en revisarlo.",
          todo: "Busca tu edificio: su página muestra cuántas viviendas declara como estabilizadas la factura de impuestos más reciente. Después pide el historial de renta de tu apartamento a Homes and Community Renewal (HCR), la agencia de vivienda del estado (hcr.ny.gov, en la sección de historial de renta). Es gratis.",
          see: { href: "/", label: "Busca tu edificio" },
        },
        {
          where: "Tu contrato te da una renta 'preferencial' más baja",
          share: "Común en edificios con exención de impuestos",
          means:
            "Desde junio de 2019, el dueño no puede quitarte la renta preferencial al renovar mientras vivas ahí. Los aumentos se calculan sobre la renta que de verdad pagas.",
          todo: "Guarda cada contrato y cada renovación. Si una renovación sube de golpe a la renta legal más alta, comunícate con Homes and Community Renewal o con un abogado de inquilinos.",
        },
        {
          where: "Se está acabando la exención de impuestos de tu edificio",
          share: "Edificios de las décadas de 1970 a 2000",
          means:
            "Los apartamentos estabilizados solo por una exención 421-a o J-51 pueden salir de la estabilización cuando termina el beneficio. Los dueños tienen que decir en el contrato que la estabilización depende de la exención.",
          todo: "Lee el anexo de tu contrato. Si nunca lo mencionó, pregúntale a un abogado de inquilinos si tu apartamento puede salir mientras vivas ahí.",
        },
        {
          where: "Rentas en un edificio viejo que perdió apartamentos estabilizados",
          share: "Unos 64,000 menos desde 2007",
          means:
            "Antes de 2019, un apartamento podía salir cuando la renta pasaba de cierto límite al quedar vacío, o después de una remodelación. Algunas salidas fueron legales y otras no; las facturas de impuestos solo muestran que la cifra bajó.",
          todo: "Pide el historial de renta. Un salto grande entre un inquilino y el siguiente es lo que hay que consultar con un abogado de inquilinos o con Homes and Community Renewal.",
        },
      ],
    },
    history: {
      title: "Cómo llegó a esto",
      rows: [
        { when: "1969", what: "La Ciudad de Nueva York aprueba la Ley de Estabilización de Rentas." },
        {
          when: "1971",
          what: "Empieza la exención 421-a para edificios de apartamentos nuevos. Los apartamentos de renta en los edificios que la reciben son estabilizados mientras dura el beneficio.",
        },
        {
          when: "1993",
          what: "Los apartamentos que pasan de cierto límite de renta pueden salir de la estabilización al quedar vacíos.",
        },
        { when: "2005", what: "La costa de Williamsburg y Greenpoint se rezonifica para torres." },
        { when: "2017", what: "La 421-a se renueva como Affordable New York." },
        {
          when: "2019",
          what: "La Ley de Estabilidad de la Vivienda y Protección del Inquilino acaba con la desregulación por desocupación y por ingresos altos.",
        },
        { when: "2022", what: "La 421-a se cierra a proyectos nuevos; la 485-x la reemplaza en 2024." },
      ],
    },
    sure: "Las cifras son la cantidad de apartamentos estabilizados que los dueños declaran en las facturas de impuestos de la ciudad, leída para cada lote de la ciudad en cada año, así que nada de esto es una muestra. El total de la ciudad, 994,000 en 2024, concuerda con la Encuesta de Vivienda y Desocupación (Housing and Vacancy Survey) de la ciudad, que cuenta cerca de un millón.",
    notShown:
      "Las facturas muestran la cifra de un edificio, no qué apartamentos son, ni tampoco una decisión legal: un dueño puede declarar mal en cualquier sentido. Las cifras de 2007 a 2017 y de 2018 a 2024 vienen de dos lecturas distintas de las facturas, y el total de la ciudad salta unos 21,000 entre 2017 y 2018. Las cifras de los edificios viejos han subido desde 2018, así que casi toda su pérdida de 64,000 fue antes. Algunos edificios de condominios se facturan en un solo lote, así que unas pocas cifras quedan en el lote equivocado. Los barrios son los de 2020 (NTA), no los nombres que usan los anuncios.",
    method: [
      "La cantidad de unidades de renta estabilizada viene de las facturas del impuesto a la propiedad del Departamento de Finanzas: de 2007 a 2017 según las extrajo taxbills.nyc, y de 2018 a 2024 según las lee nyc-doffer de JustFix. Cada cifra se cruza con un lote de PLUTO y se ubica en un barrio de 2020 según su sector censal.",
      "Un edificio cuenta como construido desde 2005 cuando el año de construcción en PLUTO es 2005 o después. Los edificios de renta son los de 6 o más viviendas cuya clase de edificio no es condominio. Al calcular proporciones, la cifra de estabilizados de un edificio no pasa de su número de viviendas.",
      "Las proporciones son apartamentos estabilizados sobre todas las viviendas del barrio, incluidos condominios y cooperativas. Los puestos son entre los 197 barrios con al menos 2,000 viviendas, y el barrio típico es la mediana.",
    ],
    sources: [
      {
        name: "Facturas de impuestos del Departamento de Finanzas",
        note: "Cantidad de unidades de renta estabilizada vía taxbills.nyc (John Krauss, CC BY-SA 4.0) y nyc-doffer de JustFix.",
      },
      {
        name: "Datos Abiertos de NYC",
        note: "PLUTO (64uk-42ks) para viviendas, año de construcción y clase de edificio; sectores censales y barrios de 2020 (63ge-mke6).",
      },
      {
        name: "Estado de Nueva York",
        note: "Ley de Estabilidad de la Vivienda y Protección del Inquilino de 2019; solicitudes de historial de renta a Homes and Community Renewal.",
      },
    ],
    date: "2026-11-30",
  },
  {
    kind: "myth",
    slug: "the-building-not-the-block",
    approved: true,
    crumb: "Estudio",
    kicker: "Estudio · Toda la ciudad · Quejas a HPD 2023 a 2025",
    figure: "2%",
    figureNote:
      "de los edificios de apartamentos de la ciudad recibió cerca de 6 de cada 10 de sus quejas por calefacción y agua caliente en 2025",
    title: "Un apartamento frío tiene más que ver con el edificio que con el barrio.",
    lede: "En 2025, un grupo pequeño de edificios recibió la mayoría de las quejas por calefacción de la ciudad. Más de la mitad de los apartamentos en edificios de 3 o más viviendas estaban en edificios sin ninguna queja en todo el año. Y los mismos edificios se repiten: uno con quejas por calefacción en 2023 y en 2024 recibió 18 veces más por vivienda en 2025 que uno sin ninguna. La fama de un barrio te dice menos de lo que crees; el historial del edificio te dice mucho.",
    claims: [
      {
        claim: "Hay barrios donde la calefacción siempre es mala.",
        verdict: "partly true",
        answer:
          "Los barrios sí varían: de 4.5 a 387 quejas por calefacción por cada 1,000 viviendas en 2025, frente a 75 en el barrio mediano. Pero incluso en los 20 con más quejas, la mitad de los edificios (52%) no tuvo ninguna en todo el año, aunque eran sobre todo los más pequeños: tenían el 28% de los apartamentos.",
        evidence:
          "Quejas a HPD por calefacción y agua caliente, 2025, por edificio; viviendas en edificios de 3 o más según PLUTO.",
      },
      {
        claim: "Lo del año pasado fue algo aislado.",
        verdict: "myth",
        answer:
          "De los 3,449 edificios en el 2% con más quejas por calefacción en 2024, el 94% volvió a estar en el 10% más alto en 2025 y el 57% otra vez en el 2% más alto. De los 137,000 edificios sin ninguna en 2023 ni en 2024, el 94% tampoco tuvo ninguna en 2025.",
        evidence: "Quejas a HPD por calefacción y agua caliente, 2023, 2024 y 2025, por edificio.",
      },
      {
        claim: "Un buen barrio quiere decir un edificio con buena calefacción.",
        verdict: "partly true",
        answer:
          "Hay menos edificios fríos, pero los hay. En los 20 barrios con menos quejas por calefacción por vivienda, 1 de cada 10 apartamentos estaba en un edificio con 10 o más en 2025 (178 edificios), frente a cerca de 1 de cada 5 en toda la ciudad.",
        evidence: "Quejas a HPD por calefacción y agua caliente, 2025; PLUTO.",
      },
      {
        claim: "Los edificios viejos son fríos.",
        verdict: "partly true",
        answer:
          "Los edificios de antes de 1940 reciben unas 4 veces más quejas por calefacción por vivienda que los construidos desde 1974 (157 frente a 39 por cada 1,000). Pero 4 de cada 5 (82%) no tuvieron ninguna en 2025, y en esos estaba el 55% de sus apartamentos.",
        evidence: "Quejas a HPD de 2025; año de construcción según PLUTO.",
      },
    ],
    measures: {
      title: "El mismo patrón en cinco barrios muy buscados para rentar, y uno donde está repartido",
      body: "Para cada lugar: la proporción de las quejas por calefacción de 2025 que vino de su 2% de edificios con más quejas, la proporción de sus apartamentos que tienen esos edificios y (Ninguna) la proporción de sus apartamentos en edificios sin ninguna queja por calefacción en todo el año. La nota da las quejas por cada 1,000 viviendas. En 178 barrios, ese 2% recibió entre el 23% y el 97%, el 61% en el barrio mediano. El patrón es más débil donde hay más quejas: en 53 barrios, entre ellos Crown Heights (South) y buena parte del Bronx y el Alto Manhattan, ese 2% recibió menos de la mitad.",
      rowHead: "Lugar",
      cols: ["El 2% recibió", "Sus viviendas", "Ninguna"],
      rows: [
        {
          label: "Ciudad de Nueva York",
          place: 64.2,
          typical: 12.2,
          unit: "%",
          extra: "54%",
          note: "172,543 edificios con 3 o más viviendas; 102 quejas por cada 1,000 viviendas",
        },
        {
          label: "Upper West Side",
          place: 59.6,
          typical: 5.48,
          unit: "%",
          extra: "65%",
          note: "46 por cada 1,000 viviendas",
        },
        {
          label: "Williamsburg",
          place: 57.8,
          typical: 5.2,
          unit: "%",
          extra: "66%",
          note: "49 por cada 1,000 viviendas",
        },
        {
          label: "Midtown East",
          place: 57.8,
          typical: 4.0,
          unit: "%",
          extra: "64%",
          note: "Murray Hill, Kips Bay, Turtle Bay; 22 por cada 1,000 viviendas",
        },
        { label: "Bushwick", place: 56.4, typical: 5.9, unit: "%", extra: "71%", note: "78 por cada 1,000 viviendas" },
        {
          label: "Upper East Side",
          place: 50.7,
          typical: 8.6,
          unit: "%",
          extra: "67%",
          note: "21 por cada 1,000 viviendas",
        },
        {
          label: "Crown Heights",
          place: 48.4,
          typical: 10.8,
          unit: "%",
          extra: "46%",
          note: "North y South; 178 por cada 1,000 viviendas, repartidas",
        },
      ],
    },
    lookup: { href: "/", label: "Busca tu edificio" },
    blocks: {
      title: "Qué significa para ti",
      body: "Lo que mejor predice el próximo invierno son los últimos dos años del edificio. Cada página de edificio aquí muestra sus quejas a HPD, la agencia de vivienda de la ciudad, mes por mes.",
      rows: [
        {
          where: "Antes de firmar en cualquier lugar",
          share: "Todos los edificios",
          means:
            "Un edificio con quejas por calefacción en 2023 y en 2024 recibió 255 por cada 1,000 viviendas en 2025; uno sin ninguna recibió 14. Esa diferencia, 18 veces (unas 15 contando por temporada de calefacción), es mucho mayor que la diferencia entre la mayoría de los barrios.",
          todo: "Busca la dirección y abre sus quejas a HPD. Si la calefacción aparece año tras año, pregúntale al dueño qué se arregló, y pregúntale también a alguien que viva ahí.",
          see: { href: "/", label: "Busca un edificio" },
        },
        {
          where: "Tu edificio es uno de esos pocos",
          share: "Unos 3,450 edificios en toda la ciudad",
          means:
            "Del 1 de octubre al 31 de mayo, adentro tiene que haber al menos 68°F de 6 a. m. a 10 p. m. cuando afuera hace menos de 55°F, y al menos 62°F de noche. El agua caliente tiene que estar a 120°F o más todo el año.",
          todo: "Llama al 311 cada vez que pase, para que HPD pueda inspeccionar. HPD puede hacer reparaciones de emergencia y cobrárselas al dueño, y los inquilinos pueden abrir un caso de reparaciones (una acción HP) en la Corte de Vivienda.",
        },
        {
          where: "Un edificio de antes de la guerra",
          share: "1.3 millones de viviendas en edificios de antes de 1940",
          means:
            "Es más probable que tenga problemas de calefacción que un edificio más nuevo, pero la mayoría no tuvo ninguna queja en 2025.",
          todo: "Juzga el edificio, no su edad: revisa su historial y pregunta si cambiaron la caldera.",
        },
        {
          where: "Un barrio con mala fama",
          share: "Los 20 con más quejas",
          means:
            "La mitad de sus edificios no tuvo ninguna queja por calefacción en todo el año, sobre todo los más pequeños.",
          todo: "No descartes una cuadra por su fama. Busca uno por uno los edificios que estás considerando.",
        },
      ],
    },
    sure: "Se cuenta cada queja por calefacción que nombra un edificio, el 93% del total de la ciudad, así que nada de esto es una muestra. Comprobado directamente con Datos Abiertos de NYC: el 2% de edificios con más quejas (3,451) recibió el 61% de las 315,142 quejas por calefacción de 2025, cerca del 64% de aquí, que deja fuera las quejas que no nombran un edificio.",
    notShown:
      "Una queja es lo que reporta un inquilino, no prueba de que no había calefacción, y algunos inquilinos llaman con más facilidad que otros. Un inquilino que llama muchas veces puede poner a un edificio cerca de los primeros puestos: se cuentan quejas, no personas. Los años calendario parten en dos la temporada de calefacción, que va de octubre a mayo. Los edificios grandes reciben más quejas solo por su tamaño, por eso la tabla muestra cuántas viviendas tiene ese 2%. Los dueños de cooperativas y condominios quizás llamen a HPD menos que los inquilinos.",
    method: [
      "Las quejas por calefacción y agua caliente vienen de los registros de quejas y problemas de HPD, contadas una vez por queja por lote y año calendario. Los edificios son lotes con 3 o más viviendas en PLUTO, ubicados en los barrios de 2020 según su sector censal.",
      "El 2% más alto es el 2% de edificios con más quejas en el año, en la ciudad o en cada barrio. Las comparaciones entre años usan las cifras de 2023, 2024 y 2025 de los mismos edificios.",
      "Las tasas por barrio son quejas por cada 1,000 viviendas en edificios de 3 o más, entre barrios con al menos 2,000 de esas viviendas. Midtown East es Murray Hill-Kips Bay junto con East Midtown-Turtle Bay; el Upper East Side y el Upper West Side son tres barrios cada uno.",
    ],
    sources: [
      {
        name: "Datos Abiertos de NYC",
        note: "Quejas y Problemas del Código de Mantenimiento de Vivienda de HPD (ygpa-z7cr); PLUTO (64uk-42ks); sectores censales y barrios de 2020 (63ge-mke6).",
      },
      {
        name: "Código de Mantenimiento de Vivienda de NYC",
        note: "Temperaturas de la temporada de calefacción y reglas del agua caliente (HPD).",
      },
    ],
    date: "2026-11-30",
  },
];
