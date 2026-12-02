// Spanish copy of the flood stories (flood.server.ts), the same shape and the same figures. A test holds
// the two together: every number in the English appears in the Spanish. Place and water names stay as
// New Yorkers write them.
import type { FloodStudy } from "./flood.server";

const ODDS = [
  "La marea de tormenta de 100 años tiene cerca de un 1% de probabilidad en cualquier año. Parece poco, pero a lo largo de 30 años sube a cerca de 1 en 4, y por eso FEMA considera de alto riesgo una zona de 100 años.",
  "Las marcas más altas no son hoy más probables; son la misma tormenta de 1 en 100 sobre un mar que sube. A medida que sube el mar, una tormenta común hace lo que hoy solo hace una rara. Por eso, más que por tormentas más fuertes, crece aquí el riesgo de inundación.",
  "La lluvia inunda mucho más seguido que el mar. Un aguacero de unas 2 pulgadas por hora, el del mapa moderado de la ciudad, cae más o menos una vez por década, e Ida dejó 3.15 pulgadas en una hora en 2021. Para quien vive en un sótano, lo más probable es que la inundación venga de la lluvia.",
];

function method(p: { place: string; surveyed: string; cell: number; waters: string; bfe: number }): string[] {
  return [
    `Terreno: el estudio de Elevación de Edificios y Subsuelos de la ciudad midió el punto más bajo del terreno junto a ${p.surveyed} edificios de ${p.place}, su primer piso y si tienen un espacio bajo tierra, en pies sobre el nivel del mar (NAVD88). Cada celda de ${p.cell} metros toma la altura del terreno de los seis edificios más cercanos.`,
    `Agua: entra desde ${p.waters} y se extiende de celda en celda, cubriendo cualquier terreno más bajo que encuentre en su camino (el método priority flood), así que un punto bajo detrás de terreno más alto se queda seco hasta que el agua rebasa ese terreno.`,
    "El agua llega a un edificio cuando pasa su punto más bajo de terreno, y a su primer piso cuando pasa ese piso. Las viviendas son las unidades residenciales de PLUTO.",
    `Marcas en el control deslizante: una marea alta común (la pleamar media superior en el Battery, según NOAA); el nivel de inundación de 100 años de FEMA para ${p.place}, ${p.bfe} pies, la mediana ponderada por área de sus zonas de 100 años; la misma tormenta con 30 pulgadas y 75 pulgadas más de mar, las estimaciones altas del Panel sobre Cambio Climático de la Ciudad de Nueva York para la década de 2050 y para 2100.`,
    "Sandy: el mapa de la ciudad de hasta dónde llegó el agua de Sandy en 2012, comparado edificio por edificio con la simulación a la altura máxima de Sandy.",
    "Lluvia: los mapas de inundación por aguas pluviales del Departamento de Protección Ambiental (2024) para 2.13 pulgadas por hora hoy y con el mar de 2050, y 3.66 pulgadas por hora con el mar de 2080. El mapa de 1.77 pulgadas está guardado en un formato que no podemos leer, así que queda fuera.",
  ];
}

const DATASETS = [
  { name: "Elevación de Edificios y Subsuelos", id: "bsin-59hv" },
  { name: "Mapas de inundación por aguas pluviales", id: "9i7c-xyvv" },
  { name: "Zona inundada por Sandy", id: "5xsi-dfpx" },
  { name: "Desagües de la ciudad", id: "8rjn-kpsh" },
  { name: "Sitios estatales de remediación", id: "c6ci-rzpg" },
  { name: "Designaciones E", id: "hxm3-23vy" },
  { name: "Entradas del metro", id: "i9wp-a4ja" },
  { name: "PLUTO", id: "64uk-42ks" },
];

const BASEMENT_TODO =
  "Pregúntale al dueño si se ha inundado antes: desde junio de 2023, todo contrato de renta en Nueva York tiene que decir si la vivienda está en zona inundable y si se ha inundado. El seguro de inquilino no cubre inundaciones; asegurar tus pertenencias con el programa federal contra inundaciones cuesta poco fuera de la zona de 100 años. Inscríbete en las alertas de inundación repentina de Notify NYC y ten claro cómo salir sin tener que bajar.";

export const FLOOD_STUDIES_ES: FloodStudy[] = [
  {
    kind: "flood",
    slug: "greenpoint-flood",
    approved: true,
    kicker: "Simulación · Greenpoint, Brooklyn",
    place: "Greenpoint",
    figure: "3,800",
    figureNote: "viviendas en edificios a los que hoy llega una marea de tormenta de 100 años, de 25,900",
    title:
      "Una marea de tormenta de 100 años llegaría hoy a los edificios de 3,800 viviendas de Greenpoint. Con el nivel del mar que se espera para la década de 2050, a 9,700.",
    lede: "Subimos el agua alrededor de Greenpoint pie a pie sobre la altura del terreno que la ciudad midió en cada edificio, y la dejamos entrar solo por donde puede llegar desde el East River y Newtown Creek. Sube el nivel del agua o cambia a lluvia, y haz clic en cualquier edificio para ver cuándo le llega el agua.",
    src: "/flood/greenpoint-flood.json?v=2026-11-30",
    bfe: 10,
    waters: "el East River y Newtown Creek",
    labels: [
      { x: 200, y: 1560, text: "East River", water: true },
      { x: 1780, y: 2390, text: "Newtown Creek", water: true },
      { x: 1914, y: 943, text: "McGolrick Park" },
      { x: 1222, y: 499, text: "McCarren Park" },
      { x: 1813, y: 2120, text: "Planta de aguas residuales" },
      { x: 2783, y: 222, text: "East Williamsburg" },
      { x: 1349, y: 2663, text: "Long Island City" },
    ],
    likely: {
      title: "Qué tan probable es",
      body: [
        "Una marea de tormenta es la marejada de una tormenta sumada a la marea normal, y Nueva York ya las ha tenido: Sandy subió el agua a unos 11.3 pies en el Battery en 2012, por encima de la marca de 100 años del control. Donna en 1960 y la tormenta del noreste de diciembre de 1992 se quedaron a pocos pies.",
        ...ODDS,
      ],
    },
    sewer: {
      title: "De dónde viene el agua",
      body: "Greenpoint desagua hacia la planta de tratamiento de Newtown Creek por alcantarillas combinadas, que llevan lluvia y aguas residuales por el mismo tubo. Cuando llueve más de lo que aguantan, los tubos de desbordamiento marcados en el mapa sueltan la mezcla al East River y al canal. Newtown Creek es un sitio Superfund desde 2010, así que en una marea de tormenta el agua que llega a tierra junto al canal es agua del canal.",
    },
    blocks: {
      title: "Qué significa en tu cuadra",
      body: "En cada tormenta, el agua llega primero a los mismos lugares. De dónde vivas depende para qué tipo de inundación prepararte.",
      rows: [
        {
          where: "Un sótano o un apartamento a nivel del jardín",
          means:
            "Los cuartos bajo tierra se inundan primero, y rápido: la lluvia que se acumula en la calle o una marea de tormenta entra por puertas, ventanas y escaleras que quedan por debajo de la acera. La mayoría de las personas que Ida mató en la ciudad en 2021 murieron en viviendas de sótano. Cerca de la mitad de los edificios estudiados de Greenpoint tienen una puerta o ventana bajo tierra.",
          todo: BASEMENT_TODO,
        },
        {
          where: "Las calles bajas junto al canal y la antigua zona industrial",
          means:
            "El terreno más bajo está a lo largo de Newtown Creek y de la costa norte y este, donde también están casi todos los sitios estatales de limpieza. Hoy una marea de tormenta de 100 años llega a los edificios de aquí, y la tormenta de la década de 2050 avanza varias cuadras tierra adentro.",
          todo: "Mira en el mapa cuándo le llega el agua a tu edificio. Lo que no puedas perder, no lo dejes en el piso ni en las jaulas de almacenamiento del sótano. Si entra agua, no te metas en ella: cerca del canal puede traer aguas residuales y todo lo que había en el suelo.",
        },
        {
          where: "Una torre nueva frente al agua",
          means:
            "Los edificios posteriores a la rezonificación de 2005 se construyeron con reglas contra inundaciones, con las viviendas por encima del nivel de inundación de diseño. Sus vestíbulos, garajes y cuartos de máquinas quedan más abajo y todavía se pueden inundar, lo que puede dejar el edificio sin luz, calefacción ni ascensores por días.",
          todo: "Pregunta dónde están las calderas y los cuartos eléctricos, y si el edificio tiene barreras contra inundaciones. Si vives en un piso alto, ten agua, medicinas y una batería cargada para unos días.",
        },
        {
          where: "Terreno más alto, tierra adentro",
          means:
            "La mayor parte de Greenpoint está entre 15 y 40 pies sobre el mar, y ninguna marea de tormenta de esta simulación llega ahí, ni siquiera en 2100. Ahí el riesgo es la lluvia: en un aguacero fuerte, el mapa de la ciudad muestra agua acumulada en unas pocas calles bajas.",
          todo: "Cambia el mapa a lluvia para ver las calles donde se acumula el agua. Limpia el desagüe frente a tu puerta antes de una tormenta, y reporta al 311 un sumidero tapado.",
        },
      ],
    },
    sure: "Dos comprobaciones. Al nivel de inundación de 100 años de FEMA para Greenpoint, 10 pies, la simulación llega a edificios con unas 3,800 viviendas; la zona de 100 años de FEMA tiene unas 4,800. Y Sandy: la ciudad registró agua en unos 930 de los edificios estudiados de Greenpoint en 2012, a lo largo del canal y de la costa norte, y la simulación a los 11.3 pies de Sandy llega al 70% de esos mismos edificios. Donde falla, el terreno junto al edificio marca más alto que el agua que llegó. El modelo no tiene muros ni desagües, así que toma los niveles más altos como un límite máximo.",
    notShown:
      "Sin malecones, muros de contención, bombas ni desagües, sin olas y sin duración de la tormenta. La altura del terreno se toma en el punto más bajo junto a cada edificio, que puede ser la escalera de un sótano, así que un edificio puede marcar más bajo que su calle. Un espacio bajo tierra no es lo mismo que un apartamento en el sótano: el estudio vio una puerta o ventana por debajo de la acera, no quién vive ahí. En 264 lotes con unas 5,500 viviendas, casi todos torres construidas después del estudio, la altura del terreno se calcula a partir de sus vecinos y no tienen primer piso.",
    method: method({
      place: "Greenpoint",
      surveyed: "4,878",
      cell: 20,
      waters: "el East River y Newtown Creek",
      bfe: 10,
    }),
    datasets: DATASETS,
    date: "2026-11-30",
  },
  {
    kind: "flood",
    slug: "red-hook-flood",
    approved: true,
    kicker: "Simulación · Red Hook, Gowanus y Carroll Gardens, Brooklyn",
    place: "Red Hook y Gowanus",
    figure: "4,600",
    figureNote: "viviendas en edificios a los que hoy llega una marea de tormenta de 100 años, de 36,800",
    title:
      "Una marea de tormenta de 100 años llegaría hoy a los edificios de 4,600 viviendas en Red Hook y Gowanus. Con el nivel del mar que se espera para la década de 2050, a 13,400.",
    lede: "Subimos el agua alrededor de Red Hook, Gowanus, Carroll Gardens y Cobble Hill pie a pie sobre la altura del terreno que la ciudad midió en cada edificio, y la dejamos entrar solo por donde puede llegar desde la bahía, el Erie Basin y el Gowanus Canal. Sube el nivel del agua o cambia a lluvia, y haz clic en cualquier edificio para ver cuándo le llega el agua.",
    src: "/flood/red-hook-flood.json?v=2026-11-30",
    bfe: 10,
    waters: "la Upper Bay, el Erie Basin y el Gowanus Canal",
    labels: [
      { x: 560, y: 2108, text: "Upper Bay", water: true },
      { x: 1055, y: 2940, text: "Buttermilk Channel", water: true },
      { x: 1013, y: 1109, text: "Erie Basin", water: true },
      { x: 2744, y: 1498, text: "Gowanus Canal", water: true },
      { x: 1646, y: 1720, text: "Red Hook Houses" },
      { x: 2153, y: 2053, text: "Carroll Gardens" },
      { x: 2364, y: 2829, text: "Cobble Hill" },
      { x: 3461, y: 1220, text: "Park Slope" },
    ],
    likely: {
      title: "Qué tan probable es",
      body: [
        "Aquí ya pasó. Sandy subió el agua a unos 11.3 pies en el Battery en 2012, por encima de la marca de 100 años del control, y el mapa de la ciudad de esa noche muestra agua en edificios con unas 10,900 viviendas de esta zona: casi todo Red Hook y las cuadras a lo largo del canal. Los Red Hook Houses se quedaron sin luz, calefacción ni agua corriente por semanas.",
        ...ODDS,
      ],
    },
    sewer: {
      title: "De dónde viene el agua",
      body: "Casi toda la zona desagua por alcantarillas combinadas, que llevan lluvia y aguas residuales por el mismo tubo. Cuando llueve más de lo que aguantan, los tubos de desbordamiento marcados en el mapa sueltan la mezcla al Gowanus Canal y a la bahía. El canal es un sitio Superfund desde 2010, y la ciudad está construyendo dos tanques grandes a su lado para retener parte del desbordamiento. En una marea de tormenta, el agua que llega a tierra a lo largo del canal es agua del canal.",
    },
    blocks: {
      title: "Qué significa en tu cuadra",
      body: "En cada tormenta, el agua llega primero a los mismos lugares. De dónde vivas depende para qué tipo de inundación prepararte.",
      rows: [
        {
          where: "Un sótano o un apartamento a nivel del jardín",
          means:
            "Los cuartos bajo tierra se inundan primero, y rápido: la lluvia que se acumula en la calle o una marea de tormenta entra por puertas, ventanas y escaleras que quedan por debajo de la acera. La mayoría de las personas que Ida mató en la ciudad en 2021 murieron en viviendas de sótano. Más de la mitad de los edificios estudiados aquí tienen una puerta o ventana bajo tierra.",
          todo: BASEMENT_TODO,
        },
        {
          where: "Red Hook, más abajo de Van Brunt y alrededor del Erie Basin",
          means:
            "Red Hook es bajo y está casi rodeado de agua: hoy la marea de tormenta de 100 años llega a muchas de sus cuadras, y con el mar de la década de 2050, a casi toda la península. Aquí es donde Sandy hizo más daño. La ciudad está construyendo una barrera contra inundaciones en parte de la costa; el modelo no la incluye.",
          todo: "Mira en el mapa cuándo le llega el agua a tu edificio. Lo que no puedas perder, no lo dejes en el piso. Si vives en vivienda pública, pregunta en la oficina de administración dónde están las calderas y los generadores, y cuál es el plan para tormentas. Si dan orden de evacuar, vete: en Sandy el agua subió de noche.",
        },
        {
          where: "A lo largo del Gowanus Canal",
          means:
            "Las cuadras bajas a ambos lados del canal se inundan desde el propio canal, y la rezonificación de 2021 está sumando miles de viviendas nuevas ahí. Los edificios nuevos de aquí tienen que poner sus viviendas por encima del nivel de inundación de diseño, pero los vestíbulos, garajes y cuartos de calderas quedan más abajo.",
          todo: "En un edificio nuevo, pregunta dónde están los cuartos de máquinas y si tiene barreras contra inundaciones para las puertas. No te metas en el agua de una inundación junto al canal: trae aguas residuales y todo lo que había en el suelo.",
        },
        {
          where: "Terreno más alto: Carroll Gardens y Cobble Hill",
          means:
            "Casi todo Carroll Gardens y Cobble Hill está muy por encima de la marea de tormenta de 2100. Ahí el riesgo es la lluvia: en un aguacero fuerte, el mapa de la ciudad muestra agua acumulada en unas pocas calles bajas y en las puertas de los sótanos.",
          todo: "Cambia el mapa a lluvia para ver las calles donde se acumula el agua. Limpia el desagüe frente a tu puerta antes de una tormenta, y reporta al 311 un sumidero tapado.",
        },
      ],
    },
    sure: "Dos comprobaciones, y las dos se sostienen. Sandy: la ciudad registró agua en edificios con unas 10,900 viviendas de aquí en 2012, y la simulación a los 11.3 pies de Sandy llega al 97% de esas mismas viviendas, más unos cientos de edificios justo fuera del límite que registró la ciudad. FEMA: su zona de 100 años tiene unas 7,700 viviendas; la simulación a los 10 pies de FEMA llega a unas 4,600, porque FEMA también cuenta las olas y el terreno justo detrás del agua. El modelo no tiene muros ni desagües, así que toma los niveles más altos como un límite máximo.",
    notShown:
      "Sin malecones, muros de contención, la nueva barrera de la costa, bombas ni desagües, sin olas y sin duración de la tormenta. La altura del terreno se toma en el punto más bajo junto a cada edificio, que puede ser la escalera de un sótano. Un espacio bajo tierra no es lo mismo que un apartamento en el sótano: el estudio vio una puerta o ventana por debajo de la acera, no quién vive ahí. 856 lotes con unas 4,500 viviendas no se estudiaron; su altura del terreno se calcula a partir de sus vecinos y no tienen primer piso.",
    method: method({
      place: "Red Hook, Gowanus, Carroll Gardens y Cobble Hill",
      surveyed: "6,481",
      cell: 20,
      waters: "la Upper Bay, el Erie Basin y el Gowanus Canal",
      bfe: 10,
    }),
    datasets: DATASETS,
    date: "2026-11-30",
  },
  {
    kind: "flood",
    slug: "long-island-city-flood",
    approved: true,
    kicker: "Simulación · Long Island City y Hunters Point, Queens",
    place: "Long Island City",
    figure: "8,400",
    figureNote: "viviendas en edificios a los que hoy llega una marea de tormenta de 100 años, de 30,300",
    title:
      "Una marea de tormenta de 100 años llegaría hoy a los edificios de 8,400 viviendas en Long Island City, casi todas en torres frente al agua. Con el mar de la década de 2050, a 15,400.",
    lede: "Subimos el agua alrededor de Long Island City y Hunters Point pie a pie sobre la altura del terreno que la ciudad midió en cada edificio, y la dejamos entrar solo por donde puede llegar desde el East River, Newtown Creek y Dutch Kills. Sube el nivel del agua o cambia a lluvia, y haz clic en cualquier edificio para ver cuándo le llega el agua.",
    src: "/flood/long-island-city-flood.json?v=2026-11-30",
    bfe: 10,
    waters: "el East River, Newtown Creek y Dutch Kills",
    labels: [
      { x: 380, y: 1165, text: "East River", water: true },
      { x: 1687, y: 277, text: "Newtown Creek", water: true },
      { x: 2572, y: 610, text: "Dutch Kills", water: true },
      { x: 1012, y: 999, text: "Hunters Point" },
      { x: 2530, y: 1276, text: "Sunnyside Yard" },
      { x: 2235, y: 1831, text: "Queensboro Plaza" },
      { x: 1855, y: 2385, text: "Queensbridge Houses" },
    ],
    likely: {
      title: "Qué tan probable es",
      body: [
        "Aquí ya pasó. Sandy subió el agua a unos 11.3 pies en el Battery en 2012, por encima de la marca de 100 años del control, y el mapa de la ciudad de esa noche muestra agua en edificios con unas 11,400 viviendas de Long Island City, a lo largo del río y del canal. El Queens-Midtown Tunnel, en el borde del barrio, se llenó de agua.",
        ...ODDS,
      ],
    },
    sewer: {
      title: "De dónde viene el agua",
      body: "Long Island City desagua por alcantarillas combinadas, que llevan lluvia y aguas residuales por el mismo tubo. Cuando llueve más de lo que aguantan, los tubos de desbordamiento marcados en el mapa sueltan la mezcla a Newtown Creek, Dutch Kills y el East River. Newtown Creek es un sitio Superfund desde 2010, así que en una marea de tormenta el agua que llega a tierra junto al canal es agua del canal.",
    },
    blocks: {
      title: "Qué significa en tu cuadra",
      body: "En cada tormenta, el agua llega primero a los mismos lugares. De dónde vivas depende para qué tipo de inundación prepararte.",
      rows: [
        {
          where: "Una torre frente al agua en Hunters Point",
          means:
            "Casi todas las viviendas a las que llega el agua aquí están en las torres junto al río, en terrenos que fueron patios de trenes y fábricas. Sus viviendas están en alto, pero el vestíbulo, el garaje, las calderas y los cuartos eléctricos están al nivel de la calle o más abajo, y un sótano inundado puede dejar el edificio sin luz, calefacción ni ascensores por días.",
          todo: "Pregunta en tu edificio dónde están los cuartos de máquinas y si tiene barreras contra inundaciones. Si vives en un piso alto, ten agua, medicinas y una batería cargada para unos días, y prepárate para usar las escaleras.",
        },
        {
          where: "Un sótano o un apartamento a nivel del jardín",
          means:
            "Los cuartos bajo tierra se inundan primero, y rápido: la lluvia que se acumula en la calle o una marea de tormenta entra por puertas, ventanas y escaleras que quedan por debajo de la acera. La mayoría de las personas que Ida mató en la ciudad en 2021 murieron en viviendas de sótano.",
          todo: BASEMENT_TODO,
        },
        {
          where: "Las cuadras bajas junto a Newtown Creek y Dutch Kills",
          means:
            "La zona industrial a lo largo del canal y de su brazo, Dutch Kills, está entre los terrenos más bajos, y hay varios sitios estatales de limpieza ahí. Hoy le llega la marea de tormenta de 100 años, y con el mar de la década de 2050 se extiende hacia Sunnyside Yard.",
          todo: "Mira en el mapa cuándo le llega el agua a tu edificio. Si entra agua, no te metas en ella: cerca del canal puede traer aguas residuales y todo lo que había en el suelo.",
        },
        {
          where: "Tierra adentro: Court Square y Queensbridge",
          means:
            "Long Island City es bajo casi en todas partes, y el terreno sube muy poco a poco lejos del agua. La marea de tormenta de 100 años de hoy no llega a Court Square ni a Queensbridge, pero con el mar de 2100 la simulación llega también a casi todas sus cuadras. Hoy el riesgo más frecuente ahí es la lluvia que se acumula en calles bajas y en las puertas de los sótanos.",
          todo: "Cambia el mapa a lluvia para ver las calles donde se acumula el agua, y luego sube el nivel del agua para ver cuándo se inunda tu cuadra. Limpia el desagüe frente a tu puerta antes de una tormenta, y reporta al 311 un sumidero tapado.",
        },
      ],
    },
    sure: "Dos comprobaciones, y las dos se sostienen. Sandy: la ciudad registró agua en edificios con unas 11,400 viviendas de aquí en 2012, y la simulación a los 11.3 pies de Sandy llega al 85% de esas mismas viviendas. FEMA: su zona de 100 años tiene unas 8,000 viviendas, y la simulación a los 10 pies de FEMA llega a unas 8,400. Una advertencia: un tercio de las viviendas de aquí están en torres que el estudio no midió, así que su terreno se calcula a partir de sus vecinos. El modelo no tiene muros ni desagües, así que toma los niveles más altos como un límite máximo.",
    notShown:
      "Sin malecones, muros de contención, bombas ni desagües, sin olas y sin duración de la tormenta. La altura del terreno se toma en el punto más bajo junto a cada edificio, que puede ser la escalera de un sótano o la rampa de un garaje. Un espacio bajo tierra no es lo mismo que un apartamento en el sótano: el estudio vio una puerta o ventana por debajo de la acera, no quién vive ahí. 216 lotes con unas 10,100 viviendas, muchos de ellos torres nuevas, no se estudiaron; su altura del terreno se calcula a partir de sus vecinos y no tienen primer piso.",
    method: method({
      place: "Long Island City",
      surveyed: "1,062",
      cell: 20,
      waters: "el East River, Newtown Creek y Dutch Kills",
      bfe: 10,
    }),
    datasets: DATASETS,
    date: "2026-11-30",
  },
  {
    kind: "flood",
    slug: "rockaways-flood",
    approved: true,
    kicker: "Simulación · Los Rockaways, Queens",
    place: "los Rockaways",
    figure: "32,500",
    figureNote: "viviendas en edificios a los que hoy llega una marea de tormenta de 100 años, de 50,500",
    title:
      "Una marea de tormenta de 100 años llegaría hoy a los edificios de 32,500 viviendas de los Rockaways, casi dos de cada tres. Sandy llegó a 37,100.",
    lede: "Subimos el agua alrededor de la península de Rockaway y Broad Channel pie a pie sobre la altura del terreno que la ciudad midió en cada edificio, y la dejamos entrar desde el océano y Jamaica Bay por donde pueda llegar. Sube el nivel del agua o cambia a lluvia, y haz clic en cualquier edificio para ver cuándo le llega el agua.",
    src: "/flood/rockaways-flood.json?v=2026-11-30",
    bfe: 9,
    waters: "el océano Atlántico, Rockaway Inlet y Jamaica Bay",
    labels: [
      { x: 8961, y: 777, text: "Océano Atlántico", water: true },
      { x: 5600, y: 5600, text: "Jamaica Bay", water: true },
      { x: 1700, y: 1300, text: "Breezy Point" },
      { x: 6679, y: 2774, text: "Belle Harbor" },
      { x: 8116, y: 3550, text: "Rockaway Park" },
      { x: 11920, y: 4771, text: "Arverne" },
      { x: 15302, y: 5991, text: "Far Rockaway" },
      { x: 9807, y: 6990, text: "Broad Channel" },
    ],
    likely: {
      title: "Qué tan probable es",
      body: [
        "Aquí ya pasó, y peor que en cualquier otra parte de la ciudad. Con Sandy, en 2012, el océano y la bahía se unieron a través de la península, y el mapa de la ciudad de esa noche muestra agua en edificios con unas 37,100 viviendas de los Rockaways. En Breezy Point, un incendio se extendió por las calles inundadas y quemó más de cien casas.",
        ...ODDS,
        "Del lado de la bahía, el mar ya está llegando sin tormenta: el mapa de la ciudad para el mar de 2050 muestra calles de Broad Channel y de la orilla de Jamaica Bay inundadas solo por la marea alta.",
      ],
    },
    sewer: {
      title: "De dónde viene el agua",
      body: "Los Rockaways están entre el océano abierto y Jamaica Bay, así que una marea de tormenta puede llegar por los dos lados a la vez. Casi toda la península desagua hacia la planta de tratamiento de Rockaway, y solo unos pocos desbordamientos de alcantarillas combinadas salen a sus orillas. Del lado de la bahía, la marea alta empuja el agua de vuelta por los desagües pluviales, y por eso la ciudad ha elevado calles en Broad Channel.",
    },
    blocks: {
      title: "Qué significa en tu cuadra",
      body: "Aquí la pregunta no es tanto si llega el agua sino qué tan alto. De dónde vivas depende cómo prepararte.",
      rows: [
        {
          where: "Un bungalow o una casa cerca de la bahía",
          means:
            "El lado de la bahía es el terreno más bajo. Hoy la marea de tormenta de 100 años llega a casi todo, y la marea alta ya inunda algunas calles. Las casas más viejas de uno y dos pisos de aquí tienen el primer piso cerca del suelo.",
          todo: "Mira en el mapa cuándo le llega el agua a tu casa y a su primer piso. Aquí el seguro contra inundaciones importa: los inquilinos pueden asegurar sus pertenencias con el programa federal contra inundaciones, y el seguro de inquilino no cubre inundaciones. Ten listo un bolso de emergencia y conoce tu zona de evacuación.",
        },
        {
          where: "Un sótano o un apartamento a nivel del jardín",
          means:
            "Los cuartos bajo tierra se inundan primero, y rápido. La mayoría de las personas que Ida mató en la ciudad en 2021 murieron en viviendas de sótano. Cerca de la mitad de los edificios estudiados aquí tienen una puerta o ventana bajo tierra.",
          todo: BASEMENT_TODO,
        },
        {
          where: "Una torre o un edificio de apartamentos cerca del boardwalk",
          means:
            "Los edificios grandes, incluida la vivienda pública, tienen las viviendas muy por encima del agua, pero sus calderas, cuartos eléctricos y ascensores están abajo. Después de Sandy, muchos pasaron semanas sin luz ni calefacción.",
          todo: "Pregúntale a la administración dónde están las calderas y los generadores, y cuál es el plan para tormentas. Ten agua, medicinas y una batería cargada para unos días, y prepárate para usar las escaleras.",
        },
        {
          where: "El lado del océano",
          means:
            "La playa y las dunas rompen las olas antes de que lleguen a las primeras cuadras, y el Cuerpo de Ingenieros del Ejército las ha reconstruido desde Sandy. Este modelo no tiene olas ni dunas, así que en la orilla del océano solo muestra agua quieta; en una tormenta de verdad, las olas se suman.",
          todo: "Sigue las órdenes de evacuación de la Zona 1, que cubre casi toda la península. Mueve el carro a un lugar más alto antes de la tormenta, no durante.",
        },
      ],
    },
    sure: "Sandy es la comprobación, y se sostiene: la ciudad registró agua en edificios con unas 37,100 viviendas de aquí en 2012, y la simulación a los 11.3 pies de Sandy llega al 95% de esas mismas viviendas. La zona de 100 años de FEMA tiene unas 17,400 viviendas, la mitad de las que alcanza la simulación a los 9 pies de FEMA; el mapa de FEMA de la ciudad es de 2007, y Sandy lo superó por mucho. El modelo no tiene muros, dunas ni desagües, así que toma los niveles más altos como un límite máximo.",
    notShown:
      "Sin malecones, dunas, muros de contención, bombas ni desagües, sin olas y sin duración de la tormenta, y con un solo nivel de agua para el océano y la bahía, aunque en una tormenta de verdad son distintos. La altura del terreno se toma en el punto más bajo junto a cada edificio. Un espacio bajo tierra no es lo mismo que un apartamento en el sótano. 2,186 lotes con unas 6,000 viviendas no se estudiaron; su altura del terreno se calcula a partir de sus vecinos y no tienen primer piso. Aquí la cuadrícula es de 30 metros, más gruesa que en las otras simulaciones, porque la península es larga.",
    method: method({
      place: "los Rockaways",
      surveyed: "12,677",
      cell: 30,
      waters: "el océano Atlántico, Rockaway Inlet y Jamaica Bay",
      bfe: 9,
    }),
    datasets: DATASETS,
    date: "2026-11-30",
  },
];
