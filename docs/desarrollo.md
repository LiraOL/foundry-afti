# Desarrollo

- [Publicar una versión](#publicar-una-versión)
- [Decisiones de diseño](#decisiones-de-diseño)
- [Estado de las pruebas](#estado-de-las-pruebas)
- [Limitaciones conocidas](#limitaciones-conocidas)

## Publicar una versión

1. Subir `VERSION` en `tools/modules_meta.py`, ejecutar `python tools/build.py manifests` y pasar en `CHANGELOG.md` los cambios de «Sin publicar» a la versión nueva.
2. Comprobar con `sh tools/check.sh`, hacer commit y subir `main`.
3. Crear y subir la etiqueta de la versión: `git tag vX.Y.Z` y `git push origin vX.Y.Z`.

El flujo `.github/workflows/release.yml` crea la release con los 18 zip, sus manifiestos y `catalog.json`. Cada versión publica todos los módulos juntos, y los manifiestos apuntan a `releases/latest`.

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
| Pasos y llaves | Los pasos no saltan al teletransportar un token. El GM no necesita la llave: quita el cerrojo con clic derecho en la puerta. |
| Quién está en una conversación | Cuenta el usuario que metió a cada personaje, no los permisos: en muchas mesas todos son propietarios de todos los personajes. |
| Lo que ve quien se une | Las líneas desde que entra. Las anteriores que oyó desde cerca siguen en su chat. |
| Idiomas | Los lee Polyglot de la ficha. La magia que permite entenderlos se reconoce por los efectos activos del personaje: identificador de D&D 5e, o nombre en español o en inglés. |
| Sonidos | CC0 de Freesound, con versión de exterior e interior por clima; los de los eventos se generan por código. Detalle en `CREDITS.md`. |

## Estado de las pruebas

**Probado en Foundry, con GM y jugadores**

- *TalkTo:* aviso al GM, varios PNJ, volúmenes por distancia, «Hablar como», retratos, imagen propia desde la ficha.
- *Wallet y Rep:* avisos animados, cambios de nivel, efecto de la reputación en los precios.
- *W.Clock:* plegar, arrastrar, modos de visualización, tiempo real y pausa.
- *B.Hide:* esconder con valor fijo y con Sigilo pasivo, informe privado al GM, búsqueda con Percepción alta y baja y con paredes de por medio, puertas y mecanismos secretos, percepción pasiva.
- *B.Interact:* placas, trampas, zonas y puertas; sonidos, daño, texto, espera y teletransporte; filtros, reinicio y palancas.
- *B.Fog:* diagnóstico y «Ver como el grupo».
- *W.Weather:* zonas de interior independientes y cambio del sonido al entrar.
- *W.Auto:* rutinas por hora, caminar a través de paredes y saltos de varias horas.
- *W.Travel:* viaje por horas y por días, raciones y llegada.
- *CallGM:* llamada, lista y respuesta.
- *Ajustes:* un jugador solo ve sus preferencias.

**Pendiente de probar en Foundry**

Lo que está en «Sin publicar» en el `CHANGELOG.md`. Se han comprobado la sintaxis y los textos en los dos idiomas y, fuera de Foundry, las cuentas de fechas, visión de noche, intentos de búsqueda, participantes de las conversaciones, alcance de la voz, saludos e idiomas. Falta, con GM y jugadores:

- Tienda: añadir objetos, comprar, vender, regatear, y saquear a un tendero muerto.
- Loot: icono y ventana al morir y al recuperarse.
- Grupos, y el paso de la reputación que ya había al primer grupo.
- Descansos con varios personajes y cambio de fecha.
- W.Control: ordenar, plegar y sacar secciones a otro monitor.
- Pasos entre escenas, llaves y compendio de trampas.
- Límite de intentos al buscar.
- Noche: personaje sin visión en la oscuridad, con ella y con una antorcha.
- TalkTo: unirse a una conversación, saludos, globos en el mapa, e idiomas con Polyglot y sus hechizos.

También falta probar la instalación con un solo enlace en un Foundry limpio, el descubrimiento compartido con todo el grupo, y el efecto de las acciones de luz, sonido ambiental, diario, macro, pausa, botín, tienda, reputación y clima desde un evento.

## Limitaciones conocidas

- En cada mundo solo hay una conversación abierta a la vez.
- El alcance de la voz se mide desde los tokens de los jugadores en la escena. Un jugador sin token solo lee las conversaciones en las que participa.
- Foundry pide una ventana de al menos 1024 × 768; por debajo, algunas ventanas no caben.
- El calendario de Foundry 14 se salta el último día de los años bisiestos: lo muestra como el 1 del año siguiente.
- B.Fog necesita que los tokens de los jugadores tengan visión; el diagnóstico lo comprueba y lo corrige.
