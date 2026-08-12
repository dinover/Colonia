# Colonia

Gestor de colonia top-down en pixelart. Phaser 3 + TypeScript + Vite.

## Correr

```
npm install
npm run dev
```

Abre en `http://localhost:5178`. Para repetir un mapa: `?seed=DEMO-0001`.

## Estado actual

Andando:

- Generación procedural de mapa con semilla (320x320 tiles, 4 biomas + río tallado)
- Props removibles sembrados por bioma (maleza / árboles / piedras)
- Render por tilemap con un tileset armado en runtime a partir de los PNG sueltos
- Cámara arrastrable con click + zoom con rueda
- Fog of war persistente, revelado inicial alrededor de la cabaña
- Agua animada
- HUD en escena separada (dinero, población, comida, día, semilla)

Pendiente (en orden sugerido):

1. Dibujo de áreas sobre la grilla + flood fill + generación de camino en el borde
2. Aldeanos: pathfinding A*, estados (idle/mover/limpiar/cultivar), asignación por área
3. Cultivo de trigo con las 4 etapas y los modificadores de río/cerro
4. Cuartel y compra de aldeanos, chozas
5. Ciclo día/noche, exploradores y caza, comida
6. Oleadas, combate, torretas
7. Guardado (localStorage) y menú de modos/dificultad

## Estructura

```
src/
  config.ts          constantes de diseño y balance (todo lo tuneable)
  main.ts            arranque de Phaser
  util/rng.ts        PRNG con semilla + ruido de valor
  world/worldgen.ts  generación de biomas, río y props
  render/tileset.ts  combina los spritesheets sueltos en un tileset único
  scenes/            Boot (carga), Game (mundo), Ui (HUD)
public/assets/       los PNG y el manifest.json del handoff de Claude Design
```

## Notas sobre los assets

Son los placeholders del handoff de Claude Design. Limitaciones conocidas que
afectan al render y que conviene tener presentes al reemplazarlos:

- No hay animación de caminata real (los 2 frames por dirección son casi iguales)
- Las 4 direcciones de las unidades no se distinguen entre sí
- Falta el set de autotiling: solo hay 3 tiles de transición y el camino tiene
  4 piezas en una sola rotación
- El tile de fog no es seamless: se ve la grilla al superponerlo
- El río es direccional (las rayas van todas en el mismo sentido)

Al reemplazarlos, mantener los nombres de archivo y el layout de frames que
describe `public/assets/manifest.json`; el código lee todo desde ahí.
