# Afti Tools

18 módulos para Foundry VTT v14 (D&D 5e 5.3), de Xia. Cada módulo se instala y se activa por separado; todos necesitan **Afti Tools · Núcleo** (`afti-core`).

## Instalar

**En este equipo (ya hecho):** los 18 módulos están copiados en `%LOCALAPPDATA%\FoundryVTT\Data\modules`. Tras copiar o actualizar módulos, reinicia Foundry o vuelve a cargar el mundo.

**Desde los zip:** `dist/<id>.zip` tiene el `module.json` en la raíz. Descomprime cada uno en `Data/modules/<id>/`.

**Desde GitHub:** en Foundry, *Módulos complementarios → Instalar módulo → URL del manifiesto*, pega la del módulo, por ejemplo:
`https://github.com/LiraOL/foundry-afti/releases/latest/download/afti-core.json`
(cambia `afti-core` por el id de cada módulo de la tabla). Foundry instala solo las dependencias que falten y avisará de las actualizaciones.

Después, en el mundo: *Gestionar módulos* → activa el Núcleo y los que quieras. La galería (**Afti Tools**) muestra todos, su estado y lo que falta por activar.

## Módulos

| Módulo | Id | Necesita | Para qué |
|---|---|---|---|
| Núcleo | `afti-core` | — | Permisos, comunicación entre clientes, acciones de token, audio, estilos y la pestaña única de ajustes. |
| Afti Tools (galería) | `afti-gallery` | — | Ver, activar y abrir los módulos. |
| Wallet | `afti-wallet` | D&D 5e | `/earn`, `/pay`, `/wallet`, cambio automático y aviso animado de monedas. |
| TalkTo | `afti-talkto` | — | Conversaciones con retratos, poses, varios PNJ y volumen (susurrar, hablar, gritar). |
| Shopy | `afti-shopy` | TalkTo, Wallet, D&D 5e | Tiendas en PNJ con carrito, compra segura y venta. |
| W.Clock | `afti-wclock` | — | Reloj y calendario: manual, por turnos o tiempo real. |
| W.Control | `afti-wcontrol` | — | Panel táctil para el GM (tablet). |
| W.Light | `afti-wlight` | W.Clock | Luz de escena y luces con horario según la hora. |
| W.Weather | `afti-wweather` | — (mejor con W.Clock) | Clima visual y sonoro, con zonas de interior. |
| W.Sound | `afti-wsound` | — | Música y ambiente por escena, zona, hora, clima y combate. |
| B.Fog | `afti-bfog` | — | Niebla de guerra con memoria y diagnóstico de la escena. |
| B.Hide | `afti-bhide` | D&D 5e | Esconderse con Sigilo contra la percepción pasiva. |
| B.Interact | `afti-binteract` | D&D 5e | Objetos interactivos: examinar, contenedores, palancas, trampas. |
| Loot | `afti-loot` | Wallet, D&D 5e | Botín de cofres y enemigos con reparto justo. |
| Rep | `afti-rep` | — | Reputación con facciones y PNJ (precios y reacciones). |
| W.Auto | `afti-wauto` | W.Clock | Rutinas de PNJ y eventos de escena según la hora. |
| W.Travel | `afti-wtravel` | W.Clock, D&D 5e | Viajes que pasan el tiempo, gastan provisiones y traen encuentros. |
| CallGM | `afti-callgm` | — | Los jugadores avisan al GM en privado. |

La tabla exacta de dependencias está en `tools/modules_meta.py`.

## Uso rápido

**Doble clic en tokens ajenos (jugadores).** Abre lo que corresponda: hablar (TalkTo), tienda (Shopy) o botín de un enemigo muerto (Loot). Si hay varias opciones, sale un menú. Los PNJ con tienda llevan un icono encima (se cambia en *Ajustes → Afti Tools → Icono de tienda por defecto*, o por tienda en su editor).

**Atajos de teclado** (se cambian en *Configurar controles*):

| Tecla | Acción |
|---|---|
| `T` | Hablar con el PNJ seleccionado o apuntado |
| `Mayús+H` | Esconderse (B.Hide) |
| `Mayús+E` | Interactuar con el objeto cercano (B.Interact) |
| `Mayús+L` | Botín cercano (Loot) |
| `Mayús+R` | Panel de reputación (Rep) |
| `Mayús+G` | Llamar al GM (CallGM) |
| `Mayús+W` | Panel W.Control (GM) |

**Comandos de chat:** `/earn 5g @Thorin motivo` (GM), `/pay 1g2p @Lyra motivo`, `/wallet`, `/rep <facción o PNJ> +5 motivo @Personaje` (GM), `/gm texto` (avisa al GM; el GM abre la lista de llamadas).

**TalkTo.** El GM puede añadir más PNJ a una conversación (botón **+** en la barra o en el HUD del token) y quitarlos con la **x**. Los botones de volumen deciden quién lee cada frase: *susurrar* solo los de la conversación, *hablar* también quien esté cerca (8 casillas), *gritar* hasta 30 casillas (ambas distancias se ajustan). Al elegir en «Hablar como» quién habla, el chat del GM pasa a ese personaje. Cuando un jugador empieza una conversación, el GM recibe un aviso con sonido y la ventana de conversación.

**W.Clock.** El reloj se arrastra por el asa ⋮⋮ y se pliega con **–**. Cada jugador elige en sus ajustes: siempre visible, solo al cambiar la hora, u oculto. El GM tiene ▶ para el tiempo real (con velocidad ×1 a ×60 en el panel grande) y puede hacer que se pare con la partida en pausa o en combate.

**W.Weather.** En el panel del clima (GM): **Dibujar zona de interior** y luego un rectángulo sobre la casa o la cueva. Dentro, el clima no se ve y se oye la versión de interior; también se puede marcar una región existente o toda la escena como interior. Los sonidos de cada clima (exterior e interior) se eligen en **Sonidos**.

**B.Fog.** En *Configurar escena* aparece el modo de exploración y un diagnóstico con arreglos de un clic (visión del token, alcance, luz global, muros…). **Ver como el grupo** en W.Control enseña al GM lo que ven los jugadores.

**B.Hide.** El GM ve los tokens escondidos semitransparentes y recibe en privado quién los ve y quién no (percepción pasiva contra la tirada).

**Wallet.** Al cambiar las monedas aparece la diferencia un segundo y después el total cuenta hacia arriba o abajo, con un sonido suave. Cada jugador elige si lo ve y su volumen.

## Ajustes

Todo está en una sola pestaña, **Afti Tools**, dentro de *Configurar ajustes*. Los jugadores solo ven sus preferencias de experiencia (volúmenes, reducir destellos, calidad de luz, texto letra a letra, reloj en pantalla, aviso de monedas). El resto es del GM.

## Desarrollo

```
python tools/build.py manifests   # module.json de cada paquete y catalog.json
python tools/build.py zip         # dist/<id>.zip y dist/<id>.json
python tools/build.py install     # copia a Data/modules de Foundry
python tools/covers.py            # portadas de la galería
sh tools/check.sh                 # sintaxis de los .js y validez de los .json (NODE=ruta a node)
```

`tools/modules_meta.py` es la fuente única de nombres, versiones y dependencias.

## Publicar en GitHub

Repositorio: `github.com/LiraOL/foundry-afti` (`GITHUB_USER` en `tools/modules_meta.py`).

1. Sube `VERSION` en `tools/modules_meta.py`, ejecuta `python tools/build.py manifests` y apunta los cambios en `CHANGELOG.md`.
2. Haz commit y sube la rama `main`.
3. Crea y sube la etiqueta de la versión: `git tag v0.1.1` y `git push origin v0.1.1`.
4. El flujo `.github/workflows/release.yml` crea la release con los 18 zip, sus manifiestos y `catalog.json`. Cada versión publica todos los módulos juntos.

## Créditos

Ver `CREDITS.md`: sonidos CC0 de Freesound (con autor y enlace) y portadas propias generadas por código.
