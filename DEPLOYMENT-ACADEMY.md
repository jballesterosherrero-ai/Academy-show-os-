# Publicación automática — SHOW OS Academy

Este proyecto se publica de forma independiente en:

- Producción: https://academy.muelleaudiovisuales.com/
- Servidor: IONOS Web Hosting mediante SFTP
- Workflow de publicación: \`.github/workflows/academy-deploy.yml\`
- Workflow de restauración: \`.github/workflows/academy-rollback.yml\`

## Configuración necesaria en GitHub

En **Settings → Secrets and variables → Actions** configura:

### Repository secrets
- \`IONOS_SFTP_USER\`: usuario SFTP de IONOS.
- \`IONOS_SFTP_PASSWORD\`: contraseña SFTP de IONOS.

### Repository variables
- \`IONOS_REMOTE_DIR\`: carpeta SFTP dedicada que corresponde al document root de \`academy.muelleaudiovisuales.com\`. Debe ser una carpeta propia de Academy, no la raíz compartida del alojamiento.

No guardes contraseñas en archivos del repositorio ni en variables de texto.

## Funcionamiento

1. Cada push a \`main\` y cada pull request ejecutan validaciones.
2. Solo los cambios que llegan a \`main\` después de pasar las validaciones intentan publicar.
3. El sitio se prepara en una carpeta limpia excluyendo GitHub, scripts y archivos de entorno.
4. El contenido actual del servidor se descarga como backup de la ejecución.
5. Se carga la nueva versión en una carpeta temporal del mismo directorio padre.
6. Se intercambian las carpetas por SFTP y se verifica la URL pública.
7. Si la comprobación HTTP falla, el script restaura la carpeta anterior.
8. Los backups de ejecución se guardan como artefactos de GitHub durante 30 días.

## Restauración manual

En GitHub abre **Actions → SHOW OS Academy · Restaurar backup → Run workflow** e introduce el ID de la ejecución cuyo artefacto \`academy-backup-ID\` quieres restaurar.

La restauración también verifica la web y conserva como artefacto la versión que estaba activa antes del rollback.

## Seguridad y límites

- El destino debe ser una carpeta dedicada de Academy.
- La conexión SSH valida la huella de clave del servidor IONOS contra las huellas ya usadas por la configuración SFTP del proyecto.
- No se ejecuta despliegue en pull requests.
- Los despliegues se serializan para evitar dos publicaciones simultáneas.
- La restauración automática protege ante fallos de health check. Los artefactos descargables tienen retención de 30 días; conserva exportaciones externas si necesitas retención más larga.
- Este pipeline solo publica Academy. No contiene rutas ni credenciales de SHOW OS.
