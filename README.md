# Seanime English Audio First

Plugin para [Seanime](https://seanime.app/) que añade un botón (**Audio EN primero**) en la ficha de cada anime para reordenar las pistas de audio de todos sus `.mkv` usando `mkvmerge`, colocando la pista en inglés (`eng` / `en`) como **primera pista física** y marcada como **`default`** (sin recodificar vídeo ni tocar subtítulos).

Útil para **Direct Play en navegador**, donde Chrome/Firefox reproducen siempre la primera pista física ignorando la bandera `default`.

## Requisitos

- Tener `mkvtoolnix-cli` (`mkvmerge`) instalado en el sistema y accesible en el `PATH`.

## Instalación en Seanime

1. Abre Seanime → **Extensions** → **Add extension** (o **Install**).
2. Pega la URL del manifiesto:
   ```
   https://raw.githubusercontent.com/JuanPardos/seanime-english-audio-first/main/manifest.json
   ```
3. Acepta los permisos solicitados (`system`, lectura/escritura en tu biblioteca de anime y ejecución de `mkvmerge`).
