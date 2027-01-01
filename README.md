# claude-code-course

Curso para uso de Claude Code.

El proyecto es un juego en el navegador: manejas el rover Perseverance («Percy») por Marte, ves datos reales de su misión y tomas fotos reales de la NASA con sus cámaras. Está hecho con Vite y Three.js.

```
npm install
npm run dev
```

Después se abre <http://localhost:5173>. Para revisarlo, `npm run check` (usa tu Google Chrome).

El control de misión del juego ([`src/telemetry/`](src/telemetry)) sigue el patrón de Open MCT, el tablero de la NASA que explica este mapa.

---

# Mapa de Open MCT

**Open MCT es un tablero de control hecho por la NASA: reúne en una pantalla del navegador los datos que envía una misión y los muestra como gráficas, tablas e imágenes.**

No trae los datos de Percy, pero sí todo lo necesario para mostrarlos. Funciona como una regleta eléctrica: el centro casi no hace nada solo, y cada función se enchufa como una pieza aparte, llamada **plugin**. Para ver a Percy hay que fabricar un enchufe: el plugin de Percy.

Un dato de **telemetría** es una medida con su hora. Por ejemplo: «24 de abril de 2024, máxima de −23,2 °C».

## El mapa

Las cajas grises son lo que ocurre para que Percy aparezca en el menú. Las verdes son el camino de cada dato hasta la pantalla. La naranja es lo que falta crear. La gráfica pide primero; las flechas gruesas muestran hacia dónde viaja el dato.

```mermaid
flowchart TB
  n1["<b>1. Página de arranque</b><br>Instala cada plugin<br>index.html:104"]
  n2["<b>2. Núcleo</b><br>Enciende el plugin<br>MCT.js:436"]
  n3["<b>3. Catálogo de objetos</b><br>Anota quién da las fichas<br>ObjectAPI.js:191"]
  n4["<b>4. Árbol lateral</b><br>Lista lo que hay para ver<br>MctTree.vue:593"]
  n5["<b>5. Selector de vistas</b><br>¿Gráfica, tabla…?<br>ViewRegistry.js:60"]
  n6["<b>6. Proveedor de Percy</b><br>Por crear. Modelo a imitar:<br>StateGeneratorProvider.js:60"]
  n7["<b>7. Pedir el pasado</b><br>«Dame de tal a tal fecha»<br>TelemetryAPI.js:495"]
  n8["<b>8. Escuchar en vivo</b><br>«Avísame si llega algo»<br>TelemetryAPI.js:560"]
  n9["<b>9. Serie de la gráfica</b><br>Ordena, guarda y avisa<br>PlotSeries.js:471"]
  n10["<b>10. Coordenadas</b><br>Hora y valor pasan a x, y<br>MCTChartLineLinear.js:27"]
  n11["<b>11. Pantalla</b><br>Pinta la línea<br>DrawWebGL.js:204"]
  n12["<b>12. Control de tiempo</b><br>Qué fechas se miran<br>MctPlot.vue:808"]

  n1 --> n2 --> n3 --> n4 --> n5
  n2 -->|el plugin registra su proveedor| n6
  n5 -->|la persona elige la gráfica| n9
  n12 --> n9
  n6 ==> n7 ==> n9
  n6 ==> n8 ==> n9
  n9 ==> n10 ==> n11

  classDef org fill:#e9eef5,stroke:#8a9bb0,color:#1b2430
  classDef dato fill:#dff1ee,stroke:#0f766e,color:#1b2430
  classDef falta fill:#fff3dc,stroke:#b45309,color:#1b2430,stroke-dasharray:6 4
  class n1,n2,n3,n4,n5,n12 org
  class n7,n8,n9,n10,n11 dato
  class n6 falta
```

La última línea de cada caja es la dirección exacta en el código: archivo y número de línea. En la tabla, cada una es un enlace a GitHub.

| N.º | Qué hace | Dónde está |
|---|---|---|
| 1 | **Página de arranque.** La página instala los plugins uno por uno. En esta línea instala uno de ejemplo; el de Percy se añadiría igual. | [`index.html:104`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/index.html#L104) |
| 2 | **Núcleo.** Instalar es ejecutar el plugin y prestarle la aplicación, para que registre en ella lo que trae. | [`src/MCT.js:436`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/MCT.js#L436) |
| 3 | **Catálogo de objetos.** Guarda la lista de quién sabe describir cada objeto. Percy entra aquí con su propio apellido: **percy**. | [`src/api/objects/ObjectAPI.js:191`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/api/objects/ObjectAPI.js#L191) |
| 4 | **Árbol lateral.** Carga los elementos del menú de la izquierda. Aquí la persona ve «Percy» y hace clic. | [`src/ui/layout/MctTree.vue:593`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/ui/layout/MctTree.vue#L593) |
| 5 | **Selector de vistas.** Pregunta a cada tipo de vista si sabe mostrar ese objeto. La gráfica dice que sí cuando hay un tiempo y algún número. | [`src/ui/registries/ViewRegistry.js:60`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/ui/registries/ViewRegistry.js#L60) |
| 6 | **Proveedor de Percy.** La pieza que consigue los datos. No existe en Open MCT; este ejemplo del repositorio muestra la forma que debe tener. | [`example/generator/StateGeneratorProvider.js:60`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/example/generator/StateGeneratorProvider.js#L60) |
| 7 | **Pedir el pasado.** Open MCT llama al proveedor con una fecha de inicio y una de fin, y espera la lista de datos. | [`src/api/telemetry/TelemetryAPI.js:495`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/api/telemetry/TelemetryAPI.js#L495) |
| 8 | **Escuchar en vivo.** Open MCT le pide al proveedor que avise con cada dato nuevo. | [`src/api/telemetry/TelemetryAPI.js:560`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/api/telemetry/TelemetryAPI.js#L560) |
| 9 | **Serie de la gráfica.** Junta lo pasado y lo nuevo en orden de tiempo. En esta línea avisa: «hay un punto nuevo». | [`src/plugins/plot/configuration/PlotSeries.js:471`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/plugins/plot/configuration/PlotSeries.js#L471) |
| 10 | **Coordenadas.** Guarda la posición horizontal del punto (el tiempo). La línea siguiente guarda la vertical (el valor). | [`src/plugins/plot/chart/MCTChartLineLinear.js:27`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/plugins/plot/chart/MCTChartLineLinear.js#L27) |
| 11 | **Pantalla.** La orden final a la tarjeta gráfica: dibujar la línea. Si no está disponible, hay otro dibujante de respaldo. | [`src/plugins/plot/draw/DrawWebGL.js:204`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/plugins/plot/draw/DrawWebGL.js#L204) |
| 12 | **Control de tiempo.** Cuando cambian las fechas visibles, la gráfica vuelve a pedir datos. | [`src/plugins/plot/MctPlot.vue:808`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/plugins/plot/MctPlot.vue#L808) |

## Las 5 piezas clave para conectar a Percy

1. **El plugin: el enchufe.** Un paquete que contiene las otras piezas. Open MCT lo recibe con una sola instrucción, «instalar».<br>[`src/MCT.js:435`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/MCT.js#L435)
2. **La ficha de Percy: su lugar en el menú.** Dice cómo se llama y quién la entrega. Sin ella, no habría nada en qué hacer clic.<br>[`src/api/objects/ObjectAPI.js:498`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/api/objects/ObjectAPI.js#L498)
3. **La lista de medidas: qué se puede graficar.** Indica el nombre y la unidad de cada medida, y cuál es la hora. Para tener gráfica hacen falta al menos una hora y un número.<br>[`example/generator/GeneratorMetadataProvider.js:10`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/example/generator/GeneratorMetadataProvider.js#L10)
4. **El proveedor de datos: el mensajero.** Va a buscar los datos y los entrega. Puede responder por el pasado, avisar en vivo o hacer ambas cosas.<br>[`src/api/telemetry/TelemetryAPI.js:167`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/api/telemetry/TelemetryAPI.js#L167)
5. **El reloj: el idioma común de las fechas.** Cada dato debe traer su hora en el formato que usa el tablero: milisegundos contados desde 1970. Si se envía en segundos, el dato aparece en 1970 y parece perdido.<br>[`src/plugins/utcTimeSystem/plugin.js:35`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/plugins/utcTimeSystem/plugin.js#L35)

La gráfica no está en la lista porque ya viene instalada: [`src/MCT.js:285`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/src/MCT.js#L285).

## Cómo conectamos Percy

Conviene empezar con algo pequeño y real: la temperatura que Percy midió en el cráter Jezero. La NASA la publica en una [dirección pública](https://mars.nasa.gov/rss/api/?feed=weather&category=mars2020&feedtype=json), sin necesidad de clave.

> [!NOTE]
> **Esos datos no son en vivo.** Al consultarla el 31 de diciembre de 2026, la dirección entregaba solo 7 días marcianos, del 21 al 27 de abril de 2024, y solo 4 tenían temperatura. Sirve para probar la conexión, no para vigilar a Percy hoy.

### 1. Encender Open MCT tal como viene

Hace falta Node 24.14.1 o más nuevo ([`package.json:143`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/package.json#L143)). En una copia de trabajo de la carpeta `openmct`:

```
npm install
npm start
```

Después se abre `http://localhost:8080`. Si aparece el tablero, la base funciona.

### 2. Crear el plugin de Percy

Reúne la ficha, la lista de medidas y el proveedor. Este borrador ya trae las tres:

<details>
<summary>Ver el código del plugin</summary>

```js
function PercyPlugin() {
  const URL_CLIMA = 'https://mars.nasa.gov/rss/api/?feed=weather&category=mars2020&feedtype=json';
  return function (openmct) {
    // 1. Un tipo de objeto nuevo, con su nombre e icono
    openmct.types.addType('percy.clima', { name: 'Clima de Percy', cssClass: 'icon-telemetry' });

    // 2. La ficha de Percy en el árbol, con su lista de medidas
    openmct.objects.addRoot({ namespace: 'percy', key: 'clima' });
    openmct.objects.addProvider('percy', {
      get: (identifier) => Promise.resolve({
        identifier, type: 'percy.clima', name: 'Percy: clima en Jezero', location: 'ROOT',
        telemetry: { values: [
          { key: 'utc', name: 'Fecha', format: 'utc', hints: { domain: 1 } },
          { key: 'max', name: 'Máxima', unit: '°C', hints: { range: 1 } },
          { key: 'min', name: 'Mínima', unit: '°C', hints: { range: 2 } }
        ] }
      })
    });

    // 3. El proveedor: entrega los datos entre dos fechas
    openmct.telemetry.addProvider({
      supportsRequest: (objeto) => objeto.type === 'percy.clima',
      request: async (objeto, { start, end }) => {
        const { sols } = await (await fetch(URL_CLIMA)).json();
        return sols
          .filter((s) => typeof s.max_temp === 'number' && typeof s.min_temp === 'number')
          .map((s) => ({ utc: Date.parse(s.terrestrial_date), max: s.max_temp, min: s.min_temp }))
          .filter((d) => d.utc >= start && d.utc <= end)
          .sort((a, b) => a.utc - b.utc);
      }
    });
  };
}
```

</details>

Se pega en `index.html`, dentro del bloque de instrucciones, antes de la primera instalación ([`index.html:102`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/index.html#L102)).

### 3. Enchufarlo

Se añade esta línea junto a las demás instalaciones, antes de la orden de arranque ([`index.html:240`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/index.html#L240)):

```js
openmct.install(PercyPlugin());
```

### 4. Mirar las fechas correctas

El tablero abre mostrando los últimos 30 minutos ([`index.html:137`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/index.html#L137)), y ahí no hay datos de Percy. En el control de tiempo se elige el modo «Fixed», del 23 al 28 de abril de 2024.

### 5. Abrir la gráfica

En el menú se hace clic en «Percy: clima en Jezero». Deben verse 4 puntos, con máximas entre −17 y −25 °C.

### 6. Después, añadir datos en vivo

Al proveedor se le agrega la función de avisar con cada dato nuevo; el modelo está en [`example/generator/StateGeneratorProvider.js:36`](https://github.com/nasa/openmct/blob/1deac4633fa14ed0fbe69ec3962aecea847da36c/example/generator/StateGeneratorProvider.js#L36). La dirección del clima no da datos en vivo, así que una buena prueba es el rover de nuestro juego en 3D: velocidad, rumbo e inclinación.

**Qué está probado:** el borrador se ejecutó por separado y leyó los 4 días reales de la NASA. Todavía no se ha probado dentro de Open MCT, porque este análisis fue solo de lectura.

---

**Commit analizado:** [`1deac4633fa14ed0fbe69ec3962aecea847da36c`](https://github.com/nasa/openmct/commit/1deac4633fa14ed0fbe69ec3962aecea847da36c)<br>
Open MCT 4.3.1, del 9 de diciembre de 2026. Los números de línea corresponden a esa versión y pueden cambiar en otras.

En el repositorio de Open MCT, «Percy» también nombra una herramienta de pruebas visuales (Percy.io). No tiene relación con el rover.

Este mismo mapa existe como página web en [`mapa-del-repo.html`](mapa-del-repo.html); para verla, descárgala y ábrela en el navegador.
