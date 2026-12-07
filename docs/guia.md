# Guía de uso

- [Para todos los módulos](#para-todos-los-módulos) · [Jugar desde el móvil](#jugar-desde-el-móvil)
- [TalkTo](#talkto) · [Rep](#rep)
- [Wallet](#wallet) · [Shopy](#shopy) · [Loot](#loot)
- [W.Clock](#wclock) · [W.Light](#wlight) · [W.Weather](#wweather) · [W.Auto](#wauto)
- [B.Fog](#bfog) · [B.Hide](#bhide) · [B.Interact](#binteract)
- [W.Control](#wcontrol) · [CallGM](#callgm)

## Para todos los módulos

**Doble clic en un token.** Un jugador que hace doble clic en el token de un PNJ abre lo que corresponda: hablar (TalkTo), tienda (Shopy) o botín (Loot). Si hay varias opciones, aparece un menú.

**Grupos.** Se crean en la sección *Grupos* de W.Control o con el botón *Grupos* de la pestaña de ajustes de la barra lateral. Puede haber varios en el mismo mundo, y cada personaje está en uno solo. El grupo *En juego* es el que usa el GM por defecto para monedas, descansos, viajes y reputación; cada jugador usa siempre el de su personaje. Sin grupos, cuentan todos los personajes juntos.

**Distancia con colores.** Al mover un token, la distancia sale en verde si le llega con su velocidad, en amarillo si tendría que correr y en rojo si no le llega ni corriendo. En combate cuenta lo ya movido en el turno, que se ve debajo del token. Cada persona lo quita en sus ajustes.

**Activar y desactivar módulos.** En la lista *Afti Tools*, cada módulo tiene *Abrir*, *Ajustes* y *Desactivar*. Al desactivar uno se recarga el mundo para todos; sus datos no se borran.

## Jugar desde el móvil

El Núcleo trae una interfaz para teléfonos. Sustituye a la de Foundry solo en el dispositivo donde se enciende: el resto de la mesa no nota nada.

**Encenderla.** Al entrar con un teléfono sale una tarjeta que la ofrece. También está en *Configurar ajustes → Afti Tools → Interfaz para móvil*. Se apaga en *Más → Interfaz normal de Foundry*.

**Antes de jugar,** el GM asigna a cada jugador su personaje y pone su token en la escena.

### El mapa

| Gesto | Qué hace |
|---|---|
| Arrastrar un dedo | Mover la vista |
| Dos dedos | Acercar y alejar |
| Tocar una casilla | Preparar el camino; **Ir** lo recorre. **Punto** fija esa casilla y deja elegir la siguiente |
| Arrastrar el token propio | Enseñar el camino mientras se arrastra, y recorrerlo al soltar |
| Tocar un token | Hablar, comprar, atacar, apuntar, acercarse. En el propio: apuntarse o abrir la ficha |
| Tocar una puerta, un cofre o una palanca | Usarlo. Si está lejos, prepara el camino hasta al lado |
| Mantener el dedo | Señalar ese punto a los demás |

Las flechas mueven el token de casilla en casilla, y el botón del centro devuelve la vista al personaje. Encima de ellas, o a su lado, salen los botones de lo que hay al alcance; si hay muchos, el último los despliega. Lo escondido no sale hasta que el personaje lo descubre.

**Recorridos con varios puntos.** Toca una casilla, pulsa **Punto**, toca la siguiente y así hasta el final; **Ir** hace el recorrido entero. La flecha quita el último punto y la ✕ lo cancela todo. Los colores son los de la [distancia](#para-todos-los-módulos).

### La barra inferior

- **Personaje:** vida, estados, concentración, características, salvaciones, habilidades y descansos. Se toca lo que se quiere tirar; *Ventaja* y *Desventaja* están abajo. Con varios personajes, el botón de la cabecera cambia de uno a otro.
- **Acciones:** armas, conjuros, mochila y rasgos. Después de atacar, el botón de daño aparece junto al pulgar, con el crítico ya contado.
- **Dados:** cualquier combinación de dados, y las últimas tiradas para repetirlas.
- **Chat:** los mensajes y la caja para escribir.
- **Más:** llamar al GM, buscar, esconderse, reputación, diarios, macros, escenas, ficha completa y las opciones de esta interfaz.

Arriba está la vida del personaje. En combate se añaden la CA, el orden de turnos, lo que se ha movido y los botones *Iniciativa* y *Terminar turno*.

Los objetivos marcados salen en una tira bajo la cabecera: al tocar uno se va a él, y con su ✕ se quita.

El gesto *atrás* del teléfono cierra lo que esté abierto.

### Ajustes del teléfono

- **Mano izquierda** y **quitar las flechas** se cambian en *Más*.
- **Pantalla completa** sale en *Más* si el navegador la permite.
- Si el mapa va lento, baja el modo de rendimiento (*Performance Mode*) de Foundry: *Más → Ajustes y salir → Configurar ajustes → Núcleo*.

Con un sistema que no sea D&D 5e funcionan el mapa, los dados, el chat y *Más*; la ficha se abre en su ventana normal.

## TalkTo

**Empezar.** Un jugador empieza con doble clic en el PNJ o con la tecla `T` cerca de él. El GM recibe un aviso con sonido. El GM puede empezarla desde el HUD del token o desde W.Control, y elige quién participa: vienen marcados los jugadores que están cerca.

**Quién participa.** La ventana de conversación se abre solo al GM y a quienes la empezaron. Otro jugador se une si se acerca y hace doble clic en cualquiera de los que hablan, o pulsa `T`. Desde ese momento aparece en la ventana, y no ve lo que se dijo antes. El GM puede enseñar la conversación a toda la mesa con un botón. Quien se va a otra escena sale de ella. En el mundo solo hay una conversación abierta a la vez.

Con un PNJ muerto, un jugador no puede empezar a hablar; el GM sí puede abrir la conversación.

**Volumen.** Decide quién recibe cada frase:

| Volumen | Quién lo oye |
|---|---|
| Susurrar | Solo los que están en la conversación |
| Hablar | También los personajes a 8 casillas o menos |
| Gritar | También los personajes a 30 casillas o menos |

Quien oye sin participar lo lee en el chat. Las dos distancias se cambian en los ajustes.

**Globos en el mapa.** Lo que se dice sale en un globo pequeño sobre el token de quien habla, y unos puntos mientras escribe. Solo lo ve quien puede oírlo, y los susurros no salen nunca. Cada jugador puede quitarlos en sus ajustes.

**Frases de saludo.** En *Poses y conversación* (menú de la cabecera de la ficha) el GM escribe las frases que el PNJ dice solo cuando alguien empieza a hablar con él, una por línea. Puede decir una al azar o todas en orden. `{nombre}` se cambia por el nombre de quien le habla.

**Idiomas.** Con [Polyglot](https://foundryvtt.com/packages/polyglot) activo aparece un selector de idioma junto al volumen.

- Un personaje solo puede hablar los idiomas de su ficha. El GM puede elegir cualquiera, y ve quién no lo entiende.
- Quien no entiende un idioma ve sus letras, sin saber cuál es, tanto en la ventana como en el chat y en los globos.
- *Comprender idiomas* y *Don de lenguas* (en español o en inglés) permiten entenderlo todo mientras dura su efecto. Con *Don de lenguas*, además, todos entienden a quien habla. Al lanzar cualquiera de los dos en D&D 5e el efecto se pone solo; se puede desactivar en los ajustes.
- A cada PNJ se le puede fijar el idioma en el que habla por defecto.
- Un personaje sin idiomas en la ficha habla el común.

**Hablar por un PNJ (GM).** Al elegir a alguien en *Hablar como*, el chat del GM también habla por ese personaje. Con **+** se añaden los PNJ seleccionados y con **x** se quitan. Las respuestas predefinidas se dicen con un toque.

**Hablar de viva voz.** El botón *Hablo* se mantiene pulsado mientras se habla y pone al personaje al frente.

**Imagen.** Cada personaje puede tener para las conversaciones una imagen distinta del retrato y del token. Se elige con el botón de diálogo sobre el retrato de la ficha, o con *Imagen de TalkTo* en el menú de su cabecera. Para usar el explorador de archivos, un jugador necesita el permiso de Foundry correspondiente; sin él, puede escribir la ruta.

## Rep

`Mayús+R` abre el panel. El jugador elige si ve la reputación de su grupo o solo la suya. El GM la cambia desde el panel o con `/rep <facción o PNJ> +5 motivo @Personaje`.

Al cambiar, un aviso muestra la diferencia, y después el valor, la barra y el nivel nuevos. Cada jugador elige si lo ve y su volumen.

## Wallet

| Comando | Quién | Qué hace |
|---|---|---|
| `/earn 5g @Thorin motivo` | GM | Da monedas |
| `/pay 1g2p @Lyra motivo` | Todos | Paga a otro personaje |
| `/wallet` | Todos | Muestra las monedas |

El cambio entre monedas es automático.

## Shopy

**Preparar la tienda (GM).** La ficha de un PNJ tiene dos pestañas más: *Tienda* y *Botín*. En *Tienda* se añaden objetos arrastrándolos (también una carpeta o un compendio entero) o con el buscador, y se ponen precio y existencias. En *Botín* está lo que se encuentra si muere: su inventario y lo que tiene a la venta. Las existencias son las mismas: lo que se vende ya no se puede saquear, y al revés. Los PNJ con tienda llevan un icono encima, que se cambia en los ajustes o en cada uno.

**Comprar y vender.** La ventana tiene una pestaña para cada cosa, y los precios van en oro, plata y cobre. En *Vender*, el jugador ve lo que lleva y lo que le pagan, elige cantidades y confirma con el total a la vista. La tienda no compra lo que no tiene precio, lo que está sin identificar ni los contenedores con algo dentro. El GM decide si la tienda compra, qué tipos de objetos y qué porcentaje paga (50 % por defecto); nunca paga más de lo que cobra por lo mismo.

**Regatear.** En cada tienda se elige cuántas veces al día puede intentarlo cada personaje (0: no se regatea). El resultado cambia el precio de todo lo que compra, y cada intento sustituye al anterior.

## Loot

Una criatura solo se puede saquear mientras está muerta y le queda algo; entonces aparece el icono. Si se recupera, el icono desaparece y se cierra la ventana de quien la estaba saqueando. `Mayús+L` abre el botín cercano.

## W.Clock

**El reloj.** Se arrastra por el asa ⋮⋮ y se pliega con **–**. Cada jugador elige si lo ve siempre, solo al cambiar la hora o nunca. Con ▶ el GM activa el tiempo real, con velocidad de ×1 a ×60, y puede hacer que se pare con la partida en pausa o en combate.

**Quién ve la hora (GM).** El botón del ojo del reloj decide qué ven los jugadores, todos o cada uno por separado: la hora completa, interrogantes en la hora y la fecha, interrogantes en todo, solo la fase del día o nada.

**Descansos (GM).** *Descanso corto* y *Descanso largo* abren una lista para marcar quién descansa, con el grupo en juego ya elegido. Cada personaje hace su descanso de D&D 5e y el reloj avanza una sola vez. Se puede elegir que no avance, y que en el corto no se gasten dados de golpe.

**Fecha (GM).** El botón *Fecha y hora*, o un clic en la fecha, permite poner día, mes, año y hora. Antes de aceptar dice cuánto avanza o retrocede.

## W.Light

La oscuridad de la escena sigue la hora, y las luces pueden tener horario. Si la oscuridad está bloqueada en la configuración de la escena, no cambia: la sección *Luz* de W.Control lo avisa y permite desbloquearla.

**Noche.** Cuando la oscuridad llega al 70 % (se ajusta), cada personaje ve según su ficha: quien no tiene visión en la oscuridad solo ve lo iluminado, y quien la tiene ve hasta su alcance en blanco y negro. La visión verdadera ve en color. No modifica los tokens ni la escena. En la sección *Luz* de W.Control se activa o se quita en cada escena y se ve qué alcanza cada personaje. *Luz de día* hace que, con luz, se vea todo lo que esté a la vista. El cambio es gradual; cada persona elige en sus ajustes cuántos segundos dura.

## W.Weather

**Zonas de interior.** *Dibujar zona de interior* marca con un rectángulo una casa o una cueva. Dentro, el clima no se ve y se oye la versión de interior. También se puede marcar toda la escena. Cada zona de la lista se activa, se renombra, se busca en el mapa y se borra por separado; *Separar* divide una zona hecha de varias partes, y *Otras regiones* permite usar una región que ya existía.

**Sonidos.** Los de cada clima, de exterior y de interior, se eligen en *Sonidos*.

## W.Auto

**Rutinas.** Se abren con el botón del calendario en el HUD del PNJ, o desde la sección *Rutinas* de W.Control. Cada una es una lista de pasos: aparecer, ocultarse, ir a un sitio, seguir una ruta o hacer una acción. Un PNJ puede tener varias y sigue una.

**De qué depende.** *La hora del mundo* sigue el reloj y se repite cada día. *El tiempo con la escena activa* y *El tiempo con un jugador en la escena* cuentan minutos y segundos reales, sin reloj, y se paran con la partida en pausa. Estas dos eligen qué pasa al terminar: volver a empezar, quedarse como está o pasar a otra rutina.

**Interrupciones.** Lo que saca a un PNJ de su rutina:

| Cuando | Se elige |
|---|---|
| Ve a un personaje | A quién (cualquiera, un grupo, unos concretos o todos menos esos) y a cuántas casillas |
| Salta una trampa o un mecanismo | Cuál y a cuántas casillas |
| Se abre una puerta | Cuál y a cuántas casillas |
| Recibe daño | — |

Entonces pasa a otra rutina, acude, espera y vuelve, empieza un combate con los que se ven, o abre una conversación con TalkTo. Se le pueden añadir más acciones, limitarlo a una rutina y hacer que ocurra una sola vez. Ejemplos:

- *Guardia que da la alarma:* una segunda rutina con el paso *Ir adonde ha pasado*, y la interrupción *Salta una trampa → Pasa a otra rutina*.
- *Centinela:* *Ve a un personaje → Empieza un combate con los que se ven*. Tiran iniciativa los PNJ, y empieza cuando han tirado los jugadores.

**Moverlo a mano** pausa su rutina; *Reanudar* la continúa. En combate, las rutinas se detienen.

**Puertas.** Los PNJ rodean las paredes, abren las puertas de su camino y las dejan como estaban.

## B.Fog

En *Configurar escena* están el modo de exploración y un diagnóstico con arreglos de un clic (visión del token, alcance, luz global, muros). *Ver como el grupo*, en W.Control, enseña al GM lo que ven los jugadores. Los tokens de los jugadores necesitan tener la visión activada.

Cada jugador recuerda dónde vio por última vez a los tokens que ha perdido de vista. Al reiniciar la niebla de la escena, se olvidan.

## B.Hide

**Esconder (GM).** Selecciona uno o varios tokens y pulsa `Mayús+H` o el botón del ninja en su HUD. Se puede tirar Sigilo por cada uno, usar su Sigilo pasivo, poner un valor fijo o elegir a mano quién lo ve. El GM los ve semitransparentes, con su valor encima, y recibe en privado quién los ve y quién no.

**Escondidos y secretos (GM).** Se abre con el botón del ninja en los controles de tokens, o en la sección *Escondidos* de W.Control. Desde ahí se esconden también puertas y mecanismos, se cambia la CD, se vuelve a tirar, se ve quién los ha descubierto y se revelan. Una puerta escondida es una pared para los jugadores hasta que alguien la encuentra; entonces la ven todos.

**Quién lo ve.** Para cada personaje se decide *Según la tirada*, *Lo ve siempre* o *No lo ve nunca*, al esconder o después, en *Escondidos y secretos*. Con *Elegir quién lo ve* no hay tirada: solo lo ven los elegidos, como un paladín a su deidad. Un jugador que se esconde tiene *Quién me ve siempre* en su ventana.

**Buscar (jugadores).** Cualquier tirada de Percepción descubre lo que esté a 6 casillas o menos, a la vista y con una CD igual o menor. Investigación sirve para puertas y mecanismos. La percepción pasiva también descubre puertas y mecanismos al acercarse. En los ajustes se cambia la distancia y si lo descubre solo quien busca o todo el grupo. En cada cosa escondida se puede elegir otra cosa, y que haga falta una tirada.

**Límite de intentos (GM).** Con *Limitar los intentos* se elige cuántas tiradas valen por personaje y cuántas entre todo el grupo. Al acabarse, las siguientes no descubren nada y solo el GM sabe por qué. En los ajustes se pone un límite general. Volver a esconder algo pone la cuenta a cero.

## B.Interact

**Eventos (GM).** Se abren con el botón ⚡ en los controles de tokens, o en la sección *Eventos y objetos* de W.Control. Se elige placa de presión, trampa, paso, zona, puerta u objeto, se marca en el mapa y se añaden las acciones en orden. Cada evento se enciende o se apaga, se prueba, se ve en el mapa, se reinicia y se borra desde su fila. Ejemplos:

- *Campanilla al abrir una puerta:* **Puerta**, clic en la puerta y **Guardar**. La campanilla ya viene puesta.
- *Placa que abre una reja mientras la pisan:* **Placa de presión**; al pisarla, *Puerta → Abrir*; al salir de ella, *Puerta → Cerrar*. Con varios encima, no se cierra hasta que sale el último.
- *Puerta con alarma:* en la puerta, *Al intentar abrirla cerrada con llave* → *Reproducir un sonido → Alarma*.

**Editar una trampa.** Doble clic o clic derecho en su marca del mapa, con la herramienta de seleccionar tokens.

**Opciones para los jugadores.** En el editor de una trampa, una placa o un objeto se prepara lo que puede intentar quien lo ha descubierto: *Saltarla*, *Desarmar*, *Examinar*, *Forzar* u otra. En cada una se pone:

- La tirada y su dificultad. El jugador ve qué se tira, pero no la dificultad.
- Las herramientas, si son necesarias o si dan ventaja. Se buscan en la mochila del personaje.
- Qué pasa al conseguirlo (queda desactivada, pasa al otro lado, se abre) y al fallar (no salta, salta, o salta si falla por 5 o más).
- Acciones para cada caso. Por ejemplo, al fallar con la cerradura de un cofre: *Reproducir un sonido → Alarma* y *Que acudan las criaturas cercanas* (con W.Auto).

El jugador pulsa la trampa y elige en el menú. Si está lejos, se le pide que se acerque.

**Pasos.** Un *Paso* lleva a otra escena, o a otro punto de la misma, a quien lo pisa, y su jugador va detrás. Se elige la casilla de llegada, si pasa todo su grupo, si se pregunta antes, si los jugadores ven el icono y si es secreto. *Crear el paso de vuelta* pone el contrario en el destino. La acción *Llevar a otra escena* sirve para cualquier evento.

**Puertas con llave.** En el apartado *Llave* del evento de una puerta se elige, se arrastra o se crea el objeto que la abre. La abre quien lo lleve o, si se marca, alguien de su grupo. Se puede gastar al usarla, volver a cerrarse con llave, y decir o no qué llave hace falta.

**Compendio de trampas.** Tiene 12 ya hechas para colocar con dos clics, y las que se guarden con el marcador de cada fila. Sirven en cualquier escena y se exportan a un archivo para otro mundo.

## W.Control

Las secciones se ordenan arrastrándolas por el asa o por su nombre, y se pliegan con un clic en el nombre. El botón de la ventana saca una sección, o el panel entero, a una ventana aparte para otro monitor; *Volver a traer* la devuelve. Cada dispositivo recuerda su orden y lo que tiene plegado.

**Fijar en columnas.** Con la chincheta, cada sección se queda en su columna y nada cambia de sitio al abrir o cerrar las demás. Se arrastran de una columna a otra, y el borde de abajo cambia su alto. El botón *Disposición* elige el número de columnas y guarda disposiciones con nombre, por ejemplo una para el combate y otra para la ciudad.

**Botones.** En la sección *Botones* se crean los propios, con las mismas acciones que los eventos: sonar una alarma, abrir un portón, mandar a los guardias a un sitio, cambiar una rutina.

## CallGM

`Mayús+G`, el botón de la barra lateral o `/gm texto` avisan al GM en privado. El GM ve la lista de llamadas, también en la tablet, y puede responder.
