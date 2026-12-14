# Destroyer 3D

Aplicación web 3D de demolición interactiva desarrollada con Three.js y físicas en tiempo real. Permite demoler grandes estadios, monumentos históricos reales y cualquier edificio o casa en formato `.glb` usando dos máquinas articuladas pesadas.

## Qué incluye

### Maquinaria demolidora
- **Liebherr HS 8100.2 (Grúa de bola · 100 t)**: péndulo 3D real con cables dinámicos de izado y tiro, giro 360° de torreta, regulador de altura de cable y latigazo de bola para derribar fachadas enteras.
- **Liebherr R 980 Demolition (Brazo alto 42 m)**: brazo articulado inclinable con gran alcance vertical y cizalla hidráulica continua para seccionar pilares, cerchas y cubiertas.

### Escenarios y entornos reales (todos derribables)
- **Spotify Camp Nou (Barcelona)**: estadio completo rodeado de la explanada de Les Corts, manzanas del Ensanche, palmeras y farolas urbanas, todo derribable al golpearlo o embestirlo.
- **Estadio Santiago Bernabéu (Madrid)**: estadio envuelto en el Paseo de la Castellana, torres de AZCA/Chamartín, arboleda del bulevar y farolas destruibles.
- **Iglesia de Ntra. Sra. de la Granada (Moguer)**: ubicada exactamente en la Plaza de la Iglesia dentro del casco urbano real de **Moguer 3D** (relieve MDT real, fachadas fotográficas HD, balcones y rejas 3D). Puedes derribar **todas las casas reales de Moguer**, los **árboles** e incluso conducir hasta el **Monasterio de Santa Clara** y demolerlo también.
- **Monasterio de Santa Clara (Moguer)**: emplazado en su solar catastral real junto a la Plaza de las Monjas, con casas, vegetación e Iglesia compañera totalmente derribables.
- **Contador de entorno en el HUD**: muestra en directo las casas/edificios, árboles/farolas y bloques del monumento compañero derribados sin alterar el porcentaje del objetivo principal.

### Añade cualquier edificio o monumento `.glb`
- **Desde el repositorio**: coloca cualquier archivo `.glb` en la raíz del proyecto o dentro de la carpeta `modelos/`. Se detecta automáticamente al arrancar (`GET /api/modelos` en local o mediante la API del repositorio en GitHub Pages).
- **Desde la propia aplicación**: pulsa **Objetivos / + GLB** (tecla `O`) o arrastra y suelta cualquier archivo `.glb` sobre la ventana eligiendo su tamaño y entorno (`Moguer`, `Barcelona`, `Madrid` o `Zona de demolición`).

## Controles

### Ordenador
- `W` / `S` · `↑` / `↓`: avanzar y retroceder orugas (`Shift` para más empuje)
- `A` / `D`: girar orugas
- `Q` / `E` · `←` / `→`: rotar torreta 360°
- `R` / `F`: subir y bajar bola o brazo alto
- `Espacio` o clic sobre el edificio: lanzar bola o morder con la cizalla
- `X` o botón **Tamaño 1× / 2×**: duplicar el tamaño y potencia de la maquinaria (`2×`)
- `Tab` o `1` / `2`: cambiar de máquina en mitad de la partida sin perder el progreso
- `C`: cambiar modo de cámara (`Seguimiento`, `Brazo / Cabina`, `Panorámica`, `A pie de obra`)
- `M`: activar o silenciar el audio procedimental

### Móvil y tablet (vertical y horizontal)
- **Joystick izquierdo (Orugas)**: mueve y gira la máquina simultáneamente con el pulgar
- **Panel táctil derecho**: botones independientes para rotar la torreta (`⟲`/`⟳`), regular altura (`▲`/`▼`) y **Lanzar bola / Morder cizalla**
- **Pantalla 3D**: arrastra con 1 dedo para orbitar la cámara, pellizca con 2 dedos para hacer zoom y toca directamente sobre una fachada para apuntar el golpe
- **Botón `1×` / `2×`**: aumenta al doble el tamaño de la máquina en cualquier momento (conservando la escala al cambiar de máquina o escenario)
- Compatible con instalación directa en pantalla de inicio (PWA) desde Chrome/Safari móvil

## Ejecución local
```bash
npm start
# Abre http://127.0.0.1:4173 en el navegador
```
