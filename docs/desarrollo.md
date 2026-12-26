# Desarrollo

- [Publicar una versión](#publicar-una-versión)
- [Decisiones de diseño](#decisiones-de-diseño)
- [Estado de las pruebas](#estado-de-las-pruebas)
- [Limitaciones conocidas](#limitaciones-conocidas)

## Publicar una versión

1. Subir `VERSION` en `tools/modules_meta.py`, ejecutar `python tools/build.py manifests` y pasar en `CHANGELOG.md` los cambios de «Sin publicar» a la versión nueva.
2. Comprobar con `sh tools/check.sh`, hacer commit y subir `main`.
3. Crear y subir la etiqueta de la versión: `git tag vX.Y.Z` y `git push origin vX.Y.Z`.

El flujo `.github/workflows/release.yml` crea la release con los 21 zip, sus manifiestos y `catalog.json`. Cada versión publica todos los módulos juntos, y los manifiestos apuntan a `releases/latest`.

`tools/modules_meta.py` es la única fuente de nombres, versión y dependencias: los `module.json` y `catalog.json` se generan a partir de él. `tools/covers.py` dibuja las portadas de la galería y `tools/effects.py` genera los sonidos de los eventos.

## Decisiones de diseño

| Tema | Decisión |
|---|---|
| `/earn` | Solo el GM. |
| Distancias de viaje | Kilómetros por defecto; se cambia en los ajustes de W.Travel. |
| Reparto de botín | Modo «libre» por defecto. |
| Ámbito de la reputación | Grupo y personaje. |
| Grupos | Un personaje está en un solo grupo. El primero que se crea hereda la reputación de grupo que ya había. |
| Facción de PNJ no vinculados | Se guarda en el actor base: todas sus copias comparten facción y reputación. |
| Valor fijo al esconder | Es la CD exacta: no se le suma la luz ni el clima. La tirada y el Sigilo pasivo sí los suman. |
| Quién descubre lo escondido | Solo quien busca, por defecto. Una puerta descubierta la ven todos. |
| Noche | Cuenta desde el 70 % de oscuridad. Se calcula en cada cliente a partir de la ficha, sin cambiar tokens ni escenas. Un token con visión en la oscuridad puesta a mano también vale. |
| Distancia con colores | Usa la velocidad de la ficha para el tipo de movimiento elegido, y el doble para correr. En combate cuenta lo ya movido en el turno; fuera de él, cada movimiento empieza de cero. |
| Opciones de las trampas | El GM resuelve la tirada y las consecuencias: la dificultad no llega a la pantalla del jugador. Añadir una opción desmarca «Quien la descubre no la pisa». |
| Rutinas por tiempo | Las cuenta el navegador del GM responsable (`timers.js`), con la partida sin pausa. No usan el reloj del mundo. |
| Interrupciones | Se comprueban en el GM responsable (`alerts.js`). «Ver» tiene en cuenta las paredes, la oscuridad y si el personaje está escondido. Las puertas que abre un PNJ en su camino no cuentan. |
| Pasos y llaves | Los pasos no saltan al teletransportar un token. El GM no necesita la llave: quita el cerrojo con clic derecho en la puerta. |
| Quién está en una conversación | Cuenta el usuario que metió a cada personaje, no los permisos: en muchas mesas todos son propietarios de todos los personajes. |
| Lo que ve quien se une | Las líneas desde que entra. Las anteriores que oyó desde cerca siguen en su chat. |
| Idiomas | Los lee Polyglot de la ficha. La magia que permite entenderlos se reconoce por los efectos activos del personaje: identificador de D&D 5e, o nombre en español o en inglés. |
| Altura en el móvil | Solo con velocidad de vuelo o de trepar en la ficha (`movement.fly`, `movement.climb`). Pone `movementAction` del token en `fly` o `climb` y sube con `canvas.tokens.moveMany({ dz })`, como el teclado de Foundry, así que el coste y los colores son los de esa velocidad. El techo es una superficie que restringe el movimiento (`scene.testSurfaceCollision`); `Token#checkCollision` no las mira. La altura del nivel no limita, porque en una escena de un solo nivel no hay techo (cada nivel nace con 20 de alto). No cambia de nivel. |
| Interfaz para móvil | Se enciende por dispositivo y solo añade la clase `afti-mobile` al `<body>`: al quitarla, Foundry vuelve a ser el de siempre. El estilo de cada módulo para el móvil va en su propio CSS. |
| Escena al recargar | Cada jugador guarda en su navegador la escena donde estaba su personaje. Vuelve a ella si el token sigue allí y el GM no ha activado otra. |
| Libros que el jugador no puede abrir | El contenido de un libro escrito en Foundry se lo da el GM (`afti-lectern.content`), solo si el personaje lo lleva o está en una estantería. Así el diario de Foundry no necesita permisos. |
| Luz para leer | Se mide en la casilla del token: luz de la escena, luces cercanas y su animación (las de fuego parpadean). Con visión en la oscuridad, la penumbra cuenta como luz y la oscuridad se ve en gris. El GM lee con luz salvo que controle el token. La luz de la escena se lee de `scene._source`: el destello de un relámpago escribe su oscuridad en los datos de la escena en memoria (`EnvironmentCanvasGroup#initialize`). |
| Tinta mágica | La ve quien tenga un efecto activo de *Detectar magia*, *Ver lo invisible* o *Visión verdadera* (por identificador, nombre en español o inglés, o el conjuro de su `origin`, que incluye la concentración de D&D 5e), o visión verdadera en la ficha. Si el conjuro no deja efecto, Lectern pone uno con su duración (`dnd5e.postUseActivity`). |
| Choque con escondidos | Se envuelve `Token#constrainMovementPath` (con libWrapper si está) solo en el movimiento de verdad, no en la vista previa, y se miran los tokens que el hook `dnd5e.determineOccupiedGridSpaceBlocking` dio por bloqueantes. Solo cuenta si acaba al lado y sin pared en medio. Los que se pueden atravesar se quitan de ese hook y del de terreno difícil. |
| Descanso largo | Hook `dnd5e.restCompleted`, en el cliente que descansa. Se quitan los efectos del actor con `isTemporary` y 86 400 s o menos (`duration.seconds`); los de asaltos o turnos también. |
| Compendios del mundo | `AFTI.core.utils.worldPack` los crea al vuelo (solo el GM). Lectern recuerda en el ajuste `supplies` qué ha creado, para no volver a poner lo que el GM borre. |
| Precios por idioma y reputación | `languageModifier` y `repModifier` multiplican al comprar y dividen al vender; la venta nunca supera lo que se cobraría al mismo personaje. |
| Semáforo | Va en `flags.afti-safety.light` del usuario, con la hora. La interfaz solo enseña al GM el color de los demás; los datos de usuario de Foundry llegan a todos los clientes, así que no es un secreto a prueba de la consola. Caduca a las 8 h para no arrastrar el de la sesión anterior. |
| Votaciones | Van en el propio mensaje de chat (`flags.afti-safety.vote`). Los votos pasan por el GM (`afti-safety.cast` y `.close`), porque un jugador no puede cambiar el mensaje de otro. |
| Tak: dónde va la partida | En el mensaje de chat (`flags.afti-tak.game`): tamaño, jugadas en PTN, quién juega y apuesta. El tablero se recalcula de las jugadas (`rules.js`, sin nada de Foundry). Las jugadas pasan por el GM, o por quien creó la partida si no hay GM, que las comprueba y rechaza las que no valen. |
| Tak: el ordenador | Busca en un *worker* (`ai-worker.js`), en el navegador de la persona contra la que juega, así que no frena el mapa. Piensa un máximo de unos 3 segundos. Si se recarga la página, sigue donde estaba. |
| Tak: apuestas | Solo con Wallet y un GM conectado. Se cobran al empezar, y se devuelven con tablas, al anular la partida o al borrar su mensaje. Con dinero en la mesa no se deshacen jugadas. |
| Tak: piezas | Las del reglamento oficial. El 7×7 no tiene reparto oficial: usa 40 piedras y 2 angulares, lo más habitual. |
| Objetos misteriosos | Usan lo *sin identificar* de D&D 5e (`system.identified` y `system.unidentified`) más `flags.afti-loot.mystery` con cuándo se revela y la imagen de verdad. `item.name` es entonces el nombre inventado también para el GM; el de verdad es `item._source.name` (`AFTI.core.utils.realItemName`). Se envuelve `Item#use`. Las fichas de objeto de D&D 5e heredan de `DocumentSheetV2`, no de `ItemSheetV2`: los hooks son los de la primera. |
| Diario | Se guarda en el propio objeto, en `flags.afti-lectern.diary`, una página por clave para que cada cambio escriba poco. Las fotos que sube un jugador sin permiso de archivos pasan por el GM. |
| Relámpagos de noche | Se calculan en cada cliente: cambian la luz que ve durante un segundo, sin guardar nada en la escena, y no se guardan en la niebla. Solo para quien está al aire libre. No sirven para leer. |
| Sonidos | CC0 de Freesound, con versión de exterior e interior por clima; los de los eventos se generan por código. Detalle en `CREDITS.md`. |

## Interfaz para móvil

El código está en `packages/afti-core/scripts/mobile/` y el estilo en `packages/afti-core/styles/afti-mobile.css`. Los demás módulos la usan a través de `AFTI.core.mobile`:

| | Para qué |
|---|---|
| `active` | Si está encendida. |
| `tile(id, { icon, label, order, test, run })` | Botón en *Más*. |
| `nearby(id, (token, { far }) => [{ id, icon, label, distance, rect, run }])` | Botones junto al pulgar según lo que hay cerca. Con `far`, todo lo que el jugador puede ver: sirve para acercarse al tocarlo. |
| `refresh()` | Volver a calcular lo que hay cerca. |
| `known(punto)` | Si el jugador ve o ha explorado ese punto: para no enseñar lo que no conoce. |
| `open(hoja)`, `openSide(pestaña)`, `close()`, `current` | Abrir, cerrar y saber qué hay abierto. |

| Hook | Cuándo |
|---|---|
| `afti.core.mobile` | Al encenderla o apagarla. |
| `afti.core.mobileToken` | Al tocar un token. |
| `afti.core.mobileHero` | Al cambiar de personaje. |
| `afti.core.mobileBack` | Con el gesto *atrás* y nada abierto. Quien aparte algo devuelve `false`. |
| `afti.core.mobileCancel` | Al cancelar un camino o la colocación de una zona. |

## Opciones de las operaciones de Foundry

Foundry escribe en el objeto de opciones que recibe `update`, `createEmbeddedDocuments` y similares. Si se reutiliza, la segunda llamada hereda datos de la primera (`parentUuid`, por ejemplo) y falla. Por eso cada módulo crea uno nuevo en cada llamada con `stamp()`.

## Estado de las pruebas

**Probado en Foundry, con GM y jugadores**

- *TalkTo:* aviso al GM, varios PNJ, volúmenes por distancia, «Hablar como», retratos, imagen propia desde la ficha. Unirse a una conversación, saludos, globos, *Hablo*, y salir de ella al cambiar de escena.
- *Idiomas:* con Polyglot 2.11.0 y sin él; idiomas de la ficha, *Comprender idiomas* y *Don de lenguas* sobre uno mismo y sobre otro, y el fin de su efecto.
- *Grupos:* varios en el mismo mundo, y el grupo en juego en descansos, viajes, reputación y reparto de monedas.
- *Wallet y Rep:* avisos animados, cambios de nivel, efecto de la reputación en los precios, reputación por grupo y por personaje.
- *Shopy y Loot:* añadir objetos, comprar, vender y regatear; tendero que muere con la tienda abierta, saquearlo, y cierre del botín al revivir.
- *W.Clock:* plegar, arrastrar, modos de visualización, interrogantes para un solo jugador, tiempo real y pausa, cambio de fecha, descansos corto y largo con varios personajes.
- *W.Light:* noche con visión en la oscuridad, sin ella y con una antorcha; escena con la oscuridad bloqueada; anochecer gradual.
- *Distancia con colores:* los tres colores al arrastrar, y lo movido en el turno en combate.
- *B.Hide:* esconder con valor fijo y con Sigilo pasivo, informe privado al GM, búsqueda con Percepción alta y baja y con paredes de por medio, puertas y mecanismos secretos, percepción pasiva, límite de intentos por personaje. Quién lo ve, elegido a mano; criatura escondida en un combate; descubrimiento para quien busca y para todo el grupo.
- *B.Interact:* placas, trampas, zonas y puertas; sonidos, daño, texto, espera, teletransporte y reputación; filtros, reinicio y palancas. Pasos con pregunta, de vuelta y con todo el grupo; puertas con llave; colocar y guardar trampas del compendio. Editar una trampa desde el mapa; opciones para los jugadores con y sin herramientas, al conseguirlas y al fallarlas, en trampas y en un cofre.
- *B.Fog:* diagnóstico, «Ver como el grupo», tokens recordados al recargar y al reiniciar la niebla.
- *W.Control:* ordenar y plegar secciones; fijar en columnas, alto de cada una, guardar y cargar una disposición, botones propios.
- *Afti Tools:* abrir, ajustes, y desactivar y activar un módulo con otros que lo necesitan.
- *W.Weather:* zonas de interior independientes y cambio del sonido al entrar.
- *W.Auto:* rutinas por hora y saltos de varias horas; rutinas por tiempo con la escena activa y con un jugador en ella; interrupciones al ver a un personaje, saltar una trampa, abrirse una puerta y recibir daño; acudir y volver, cruzando puertas y rodeando enemigos; combate y conversación automáticos.
- *W.Travel:* viaje por horas y por días, raciones, llegada, y encuentro con el grupo en juego.
- *CallGM:* llamada, lista y respuesta; aviso del GM a todos y a un jugador.
- *Interfaz para móvil,* en un navegador de escritorio con tamaño de teléfono (vertical y horizontal) y de tableta: gestos, caminos con puntos de paso, puertas, palanca, cofre y opciones de una trampa; objetivos, también uno mismo; cosas escondidas que no salen hasta descubrirlas; ataque, daño y conjuros; combate; conversación, compra y botín; chat, diarios, ajustes y ficha completa; viaje a otra escena; corte de red; modo zurdo; apagarla. Subir y bajar volando y trepando, por encima del alto del nivel en exterior, bajo un techo y al salir de él, vuelta a andar en el suelo, coste en combate, sin flechas y en modo zurdo, y oculto para quien no vuela ni trepa.
- *Ajustes:* un jugador solo ve sus preferencias.
- *Lectern:* libro escrito y en PDF, tapa en vivo, luz (oscuridad, penumbra con antorcha, visión en la oscuridad, tinta que brilla), idiomas con Polyglot en libros, PDF y diario. Estantería: marcador, leer, coger y dejar como jugador. Diario: crearlo al abrir la pestaña, escribir, pluma, goma, mover y redimensionar, tintas, añadir hojas, pegar una imagen mostrada y enseñar páginas a otro usuario. En tamaño de teléfono: estantería cercana, leer, deslizar y escribir.
- *W.Weather:* relámpagos de noche al aire libre, y que no queden en la niebla.
- *Tinta mágica:* libro entero ilegible sin magia y legible con la concentración de *Detectar magia* al momento; efecto propio cuando no hay otro; nota mágica del diario tenue para quien escribe; frasco de tinta mágica en la barra; el destello de un relámpago no cambia la luz para leer.
- *Compendios:* tintas y diario en blanco al activar Lectern; llave nueva de cofre y de puerta en *Llaves*.
- *B.Interact:* cofre cerrado sin la llave, abierto con ella desde el compendio, y que se quede abierto.
- *B.Hide:* choque de un jugador con un escondido (pregunta al GM, *Lo descubre* y *Sigue escondido*), parada por una pared sin aviso, atravesarlo marcado como *Se puede atravesar*, y los campos del desglose.
- *W.Clock:* descanso largo con efectos de 8 h, *Ayuda* (bajan los puntos de golpe), asaltos, 7 días y sin duración; descanso corto; ajuste apagado; casilla de la ventana del descanso.
- *Safety:* los tres colores como jugador, aviso al GM, ventana y sección de W.Control, *A verde* y *Todos a verde*. Votación de un jugador y del GM, sí o no y opciones propias, cambiar y quitar el voto, empate, terminarla quien puede y quien no. En tamaño de teléfono.
- *Tak:* reglas comprobadas contra los recuentos publicados de jugadas posibles (5×5, 4 de profundidad) y con partidas al azar. En Foundry, dos jugadores con GM y sin él, contra el ordenador, contra un PNJ, dos personas en la misma pantalla, y mirar una partida ajena; con ratón, con teclado y en tamaño de teléfono. Camino, rendirse, tablas, deshacer, revancha, anular y borrar el mensaje; apuestas entre jugadores y con un PNJ; *¡Tak!* automático y a mano; recargar a mitad de partida; el GM juega por un PNJ. La acción *Jugar a Tak* de los eventos y la sección de W.Control.
- *Objetos misteriosos:* usarlo como jugador en la ficha y en el móvil, ponérselo, atacar con él, revelarlo el GM, *Usar sin revelar*, intento de identificarlo como jugador; en un cofre, en una tienda (con copia desde el compendio) y dentro de una mochila; que no se junte con el identificado.
- *Shopy:* idioma del tendero al comprar y al vender, nota para el jugador; porcentaje por tienda para desconfiado, amistoso y aliado, tabla de Rep si está vacío; hostil no vende; tope de lo que paga.

**Pendiente de probar en Foundry**

- Interfaz para móvil en un teléfono de verdad, Android y iPhone: el teclado, el rendimiento del mapa, la vibración y la pantalla encendida. Y con un sistema que no sea D&D 5e.
- W.Control: sacar una sección o el panel entero a otra ventana, y devolverlos.
- B.Hide: límite de intentos por grupo.
- Grupos: paso de la reputación que ya había al primer grupo que se crea.
- B.Interact: exportar e importar el compendio de trampas, y el efecto de las acciones de luz, sonido ambiental, diario, macro, pausa, botín, tienda y clima.
- Instalación con un solo enlace en un Foundry limpio.
- Lectern: subir una foto al diario desde el ordenador de un jugador sin permiso de archivos.
- Lectern: lanzar *Ver lo invisible* y *Visión verdadera* desde la ficha. *Detectar magia* se probó con la pestaña del jugador en segundo plano, donde el uso del conjuro no termina de mostrarse; el efecto sí se crea.
- CallGM: escribir el aviso desde la sección de W.Control (usa la misma plantilla que la ventana).

## Limitaciones conocidas

- En cada mundo solo hay una conversación abierta a la vez.
- El alcance de la voz se mide desde los tokens de los jugadores en la escena. Un jugador sin token solo lee las conversaciones en las que participa.
- Foundry pide una ventana de al menos 1024 × 768. En un teléfono se usa la [interfaz para móvil](guia.md#jugar-desde-el-móvil); sus ventanas cubren lo que necesita un jugador, no las herramientas del GM.
- La página de entrada de Foundry, donde se elige el usuario, no la puede cambiar ningún módulo.
- En el móvil, la pantalla solo se mantiene encendida si se entra por `https`, y el iPhone no deja vibrar a las páginas web.
- El calendario de Foundry 14 se salta el último día de los años bisiestos: lo muestra como el 1 del año siguiente.
- B.Fog necesita que los tokens de los jugadores tengan visión; el diagnóstico lo comprueba y lo corrige.
