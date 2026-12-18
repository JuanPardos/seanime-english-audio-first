# Seanime English Audio First

Plugin para [Seanime](https://seanime.app/) que añade:

1. **Selector de idioma en Direct Play:** dentro del modal **Playback info** de Mediastream (solo cuando `Stream type: DIRECT`), muestra un desplegable **Audio track** con los idiomas disponibles en el `.mkv`. Al elegir otro idioma, reordena las pistas con `mkvmerge` y recarga el reproductor.
2. **Botón rápido en la ficha del anime:** añade **Audio EN primero** para poner el audio en inglés como primera pista física y `default` en todos los `.mkv` de la serie.

## Requisitos

- Tener `mkvtoolnix-cli` (`mkvmerge`) instalado en el sistema y accesible en el `PATH`.

## Instalación en Seanime

1. Abre Seanime → **Extensions** → **Add extension** (o **Install**).
2. Pega la URL del manifiesto:
   ```
   https://raw.githubusercontent.com/JuanPardos/seanime-english-audio-first/main/manifest.json
   ```
3. Acepta los permisos solicitados (`system`, lectura/escritura en tu biblioteca de anime, ejecución de `mkvmerge` y `dom-script-manipulation`).
