# Agenda Trabajo (HTML)

App tipo agenda/tareas para móvil, hecha en **HTML + CSS + JavaScript** (sin frameworks).

## Funciones incluidas
- Crear, editar, borrar registros
- Campos opcionales: fecha nota, fecha límite, población, ubicación, ubicación interna, nota
- Estado: pendiente / realizado (mutuamente excluyentes)
- Fotos múltiples por registro (guardadas como DataURL en localStorage)
- Listado con:
  - búsqueda de texto
  - filtros por fecha (fecha nota o fecha límite)
  - filtro por estado
  - ordenación
  - selección múltiple (checkbox)
- BACKUP:
  - exportar JSON: generar + copiar + crear fichero .json
  - importar JSON: pegar o cargar fichero (reemplaza datos)
  - imprimir: selección o filtro
- Ajustes: 5 temas (BLANCO, NEGRO, VERDE, AMARILLO, ROJO)
- PWA-lite: se puede “instalar” desde el navegador y funciona offline (service worker).

## Ejecutar
### Opción A (rápida)
Abrir `index.html` en el navegador.

### Opción B (recomendado en móvil / PWA)
Usa un servidor local (por ejemplo con Node):
```bash
npx serve .
```
y abre la URL en el móvil en la misma Wi-Fi.

## Notas
- Los datos se guardan en el dispositivo (localStorage).  
- Si adjuntas muchas fotos, el navegador puede quedarse sin espacio. Para eso está el BACKUP.
