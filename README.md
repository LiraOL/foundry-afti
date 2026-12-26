# Afti Tools

[![Versión](https://img.shields.io/github/v/release/LiraOL/foundry-afti?label=versi%C3%B3n)](https://github.com/LiraOL/foundry-afti/releases/latest)
![Foundry VTT v14](https://img.shields.io/badge/Foundry%20VTT-v14-informational)
![D&D 5e 5.3](https://img.shields.io/badge/D%26D%205e-5.3-informational)

Colección de 21 módulos para [Foundry Virtual Tabletop](https://foundryvtt.com/) que cubren lo que pasa en la mesa entre combate y combate: conversaciones con retratos, tiendas, botín, reputación, el paso del tiempo, la luz, el clima, los viajes, los libros, los secretos y las trampas.

Los módulos son independientes: se activa solo lo que hace falta y, cuando hay varios activos, trabajan juntos. Por ejemplo, la reputación cambia los precios de las tiendas, la hora cambia la luz de la escena y el clima afecta a la percepción.

- [Características](#características)
- [Requisitos](#requisitos)
- [Instalación](#instalación)
- [Módulos](#módulos)
- [Primeros pasos](#primeros-pasos)
- [Configuración](#configuración)
- [Desarrollo](#desarrollo)
- [Créditos y licencia](#créditos-y-licencia)

## Características

**Rol y personajes**

- Conversaciones a pantalla completa con retratos, poses, varios PNJ y frases de saludo. Solo entra quien empieza a hablar; los demás se unen al acercarse.
- Susurrar, hablar o gritar decide quién oye cada frase, y lo que se dice aparece en globos sobre los tokens.
- Idiomas con [Polyglot](https://foundryvtt.com/packages/polyglot): cada personaje habla los que sabe y entiende los que entiende, incluidos los hechizos que lo permiten.
- Reputación con facciones y PNJ, por personaje y por grupo, con efecto en precios y reacciones.
- Libros con tapa a medida que se leen hoja a hoja, escritos en Foundry o en PDF, y estanterías en el mapa de donde los personajes los cogen. Para leer hace falta luz y, con Polyglot, saber el idioma.
- Un diario en la ficha de cada personaje para escribir, dibujar con tintas de colores y pegar imágenes. La tinta mágica solo se lee con *Detectar magia* y conjuros parecidos.

**Un juego de mesa dentro de la partida**

- [Tak](https://crabfragmentlabs.com/tak), para dos: contra otro jugador, contra un PNJ o contra el ordenador, con tres niveles y apuestas con el dinero de los personajes. Trae las reglas explicadas, y los demás pueden mirar.

**Economía**

- Monedas con comandos de chat, cambio automático y registro.
- Tiendas en los propios PNJ: carrito, venta de objetos, regateo y existencias. Los precios cambian si no se habla el idioma del tendero y con la reputación.
- Botín de cofres y enemigos, con reparto.
- Objetos misteriosos: los jugadores no saben qué hacen hasta que los usan; el GM sí.

**Mundo**

- Reloj y calendario, descansos del grupo que acaban con los efectos temporales, y luz de escena según la hora. De noche cada personaje ve según su ficha.
- Clima con efectos visuales y sonoros, zonas de interior, y música y ambiente automáticos. De noche, los relámpagos dejan ver la escena un instante.
- Rutinas de PNJ que siguen el reloj o el tiempo en la escena, y que se interrumpen al ver a alguien o al saltar una trampa.

**Exploración**

- Criaturas, puertas y mecanismos escondidos que se descubren con tiradas de Percepción, o que ve solo quien elige el GM. Quien choca con una criatura escondida se para, salvo que esté en el techo o volando.
- Trampas que los jugadores pueden saltar, desarmar o examinar, con las tiradas y las consecuencias que prepara el GM.
- Placas de presión, trampas, pasos entre escenas, puertas y cofres con llave, y objetos interactivos, sin escribir macros. Las llaves van a un compendio.
- Niebla de guerra con memoria, y viajes con provisiones y encuentros.

**Dirección de la partida**

- Panel táctil para el GM, pensado para una tablet o un segundo monitor, con disposiciones guardadas y botones propios.
- Distancia con colores al mover un token: verde, amarillo si hay que correr y rojo si no llega.
- Varios grupos de personajes en el mismo mundo.
- Avisos privados de los jugadores al GM, y del GM a todos o a uno.
- Semáforo de seguridad: cada jugador se pone en verde, amarillo o rojo, y solo lo ve el GM.
- Votaciones de grupo, con sí o no o con opciones propias, que empieza cualquiera.

**Jugar desde el móvil**

- Interfaz opcional para teléfonos: el mapa con los dedos, subir y bajar si se vuela o se trepa, ficha resumida de D&D 5e, dados, chat, tiendas y conversaciones a una mano. Se enciende en cada dispositivo y no cambia nada para los demás.

## Requisitos

| | Versión |
|---|---|
| Foundry VTT | v14 (verificado con la 14.367) |
| Sistema D&D 5e | 5.3 o posterior, solo para los módulos que lo indican en la [tabla](#módulos) |
| Polyglot | Opcional. Añade los idiomas a las conversaciones de TalkTo y a los libros y diarios de Lectern |

La interfaz está en español y en inglés.

## Instalación

En la pantalla de configuración de Foundry, abre **Módulos complementarios → Instalar módulo**, pega esta dirección en **URL del manifiesto** y pulsa **Instalar**:

```
https://github.com/LiraOL/foundry-afti/releases/latest/download/afti-gallery.json
```

Se instala la galería **Afti Tools** y Foundry ofrece instalar los demás módulos con ella. Después, activa en el mundo los que quieras usar desde **Gestionar módulos**; la galería muestra cuáles están activos y qué les falta.

**Un solo módulo.** Usa la misma dirección cambiando `afti-gallery` por el identificador del módulo. Foundry instala también sus dependencias.

**Instalación manual.** Descarga el zip del módulo desde [Releases](https://github.com/LiraOL/foundry-afti/releases) y descomprímelo en `Data/modules/<id>/`.

**Actualizaciones.** Se reciben con **Buscar actualizaciones**, como en cualquier otro módulo. Los cambios de cada versión están en [CHANGELOG.md](CHANGELOG.md).

## Módulos

Todos necesitan el **Núcleo** (`afti-core`), que se instala solo.

| Módulo | Identificador | Necesita | Descripción |
|---|---|---|---|
| **Control** | | | |
| Núcleo | `afti-core` | — | Permisos, comunicación entre clientes, grupos, acciones, audio, estilos comunes e interfaz para móvil. |
| Afti Tools | `afti-gallery` | — | Galería para ver, activar, desactivar y abrir los módulos. |
| W.Control | `afti-wcontrol` | — | Panel táctil del GM, con secciones que se ordenan y se sacan a otra ventana. |
| CallGM | `afti-callgm` | — | Avisos privados de los jugadores al GM, y del GM a los jugadores. |
| Safety | `afti-safety` | — | Semáforo de seguridad de los jugadores y votaciones del grupo. |
| **Rol** | | | |
| TalkTo | `afti-talkto` | — | Conversaciones con retratos, poses, volumen de voz, globos en el mapa e idiomas. |
| Rep | `afti-rep` | — | Reputación con facciones y PNJ, propia y de cada grupo. |
| Lectern | `afti-lectern` | D&D 5e | Libros con tapa, estanterías en el mapa y el diario de cada personaje. |
| Tak | `afti-tak` | — | El juego de mesa Tak, contra jugadores, PNJ o el ordenador. Las apuestas necesitan Wallet. |
| **Economía** | | | |
| Wallet | `afti-wallet` | D&D 5e | Dinero con `/earn`, `/pay` y `/wallet`, y cambio automático. |
| Shopy | `afti-shopy` | TalkTo, Wallet, D&D 5e | Tiendas en PNJ: compra, venta, regateo y precios por idioma y reputación. |
| Loot | `afti-loot` | Wallet, D&D 5e | Botín de cofres y enemigos con reparto, y objetos misteriosos. |
| **Mundo** | | | |
| W.Clock | `afti-wclock` | — | Reloj y calendario: manual, por turnos o en tiempo real. Descansos del grupo. |
| W.Light | `afti-wlight` | W.Clock | Luz de escena y luces con horario según la hora, y visión nocturna. |
| W.Weather | `afti-wweather` | — | Clima visual y sonoro, con zonas de interior. |
| W.Sound | `afti-wsound` | — | Música y ambiente por escena, zona, hora, clima y combate. |
| W.Auto | `afti-wauto` | W.Clock | Rutinas de PNJ con interrupciones, y eventos de escena. |
| **Exploración** | | | |
| B.Fog | `afti-bfog` | — | Niebla de guerra con memoria y diagnóstico de la escena. |
| B.Hide | `afti-bhide` | D&D 5e | Criaturas, puertas y mecanismos escondidos, y tiradas para descubrirlos. |
| B.Interact | `afti-binteract` | D&D 5e | Placas, trampas, pasos, zonas, puertas y cofres con llave, y objetos interactivos. |
| W.Travel | `afti-wtravel` | W.Clock, D&D 5e | Viajes que pasan el tiempo, gastan provisiones y traen encuentros. |

## Primeros pasos

1. **Panel del GM.** `Mayús+W` abre W.Control, que reúne las secciones de todos los módulos activos.
2. **Un PNJ con el que hablar.** En el menú de la cabecera de su ficha, abre **Poses y conversación**, marca *Se puede hablar con él* y escribe, si quieres, sus frases de saludo.
3. **Una tienda.** En la pestaña **Tienda** de la ficha del PNJ, arrastra los objetos que vende.
4. **Los jugadores** hacen doble clic en el token de un PNJ para hablar, comprar o saquear. Si hay varias opciones, aparece un menú.
5. **Quien juega con el teléfono** acepta la interfaz para móvil al entrar. Está explicada en la [guía](docs/guia.md#jugar-desde-el-móvil).

| Tecla | Acción |
|---|---|
| `T` | Hablar con el PNJ más cercano, o unirse a la conversación |
| `Mayús+H` | Esconderse |
| `Mayús+F` | Buscar lo escondido |
| `Mayús+E` | Interactuar con el objeto cercano |
| `Mayús+L` | Botín cercano |
| `Mayús+R` | Panel de reputación |
| `Mayús+G` | Llamar al GM |
| `Mayús+W` | Panel W.Control (GM) |

Las teclas se cambian en **Configurar controles**.

La [guía de uso](docs/guia.md) explica cada módulo con detalle.

## Configuración

Todos los ajustes están en una sola pestaña, **Afti Tools**, dentro de **Configurar ajustes**. El GM ve los ajustes del mundo. Los jugadores solo ven sus preferencias: interfaz para móvil, volúmenes, globos de diálogo, calidad de la luz, reducción de destellos, texto letra a letra, reloj y avisos.

## Desarrollo

Los módulos son JavaScript sin compilar: no hay dependencias que instalar. Las herramientas necesitan Python 3.

```
packages/<id>/         código de cada módulo (scripts, plantillas, estilos, textos y sonidos)
tools/modules_meta.py  nombres, versión y dependencias de todos los módulos
tools/build.py         genera los manifiestos y los zip, e instala en un Foundry local
tools/check.sh         comprueba la sintaxis de los .js y los .json
```

```sh
python tools/build.py manifests   # module.json de cada paquete y catalog.json
python tools/build.py zip         # dist/<id>.zip y dist/<id>.json
python tools/build.py install     # copia los paquetes a Data/modules
sh tools/check.sh                 # comprobaciones (necesita Node)
```

Las decisiones de diseño, el estado de las pruebas y los pasos para publicar una versión están en [docs/desarrollo.md](docs/desarrollo.md).

Los errores y las propuestas se reciben en [Issues](https://github.com/LiraOL/foundry-afti/issues). Para un error, indica la versión de Foundry, la del sistema y los demás módulos activos.

## Créditos y licencia

Autor: Xia.

Los sonidos de terceros son CC0 y proceden de Freesound. Los sonidos de los eventos y las portadas de la galería son propios. Tak es un juego de James Ernest y Patrick Rothfuss; este módulo es una versión no oficial. El detalle, con autores y enlaces, está en [CREDITS.md](CREDITS.md).

El código no tiene todavía una licencia de uso publicada.
