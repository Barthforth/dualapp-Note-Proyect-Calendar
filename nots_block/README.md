# Dual App — Notas / Proyecto-Actividad / Agenda

App personal hecha con Expo (React Native), tema oscuro con contrastes violeta/lila neón. Todos los datos se guardan solo en el dispositivo (AsyncStorage), sin backend ni cuentas externas.

## Pestañas

- **Notas**: lista con título/contenido, notas fijadas (máx. 5) y búsqueda por título.
- **Proyecto/Actividad**: rastreador semanal de hábitos/tareas (diario o días específicos), marcado hecho/no hecho neón, rachas, historial de finalizados y gráfica de cumplimiento semanal.
- **Agenda**: calendario propio + lista, tareas diarias/semanales/por fecha/anuales (cumpleaños), cuenta regresiva, recordatorios locales y festivos de México.

## Seguridad

Ícono de engranaje en el encabezado abre "Perfil y seguridad": nombre, fecha de nacimiento (se agrega sola como recordatorio anual) y un PIN de 4 dígitos opcional que bloquea toda la app. El PIN se guarda como hash (SHA-256), nunca en texto plano. **Nota importante**: esto es un candado de acceso, no cifrado de datos — AsyncStorage guarda el contenido en texto plano en la carpeta de la app. Si se olvida el PIN, la única salida es "Olvidé mi PIN", que borra todos los datos del dispositivo.

## Desarrollo

Este proyecto se desarrolló en [Snack](https://snack.expo.dev). Para trabajar con él localmente:

```bash
npm install
npx expo start
```

## Generar un APK (EAS Build)

1. Cuenta gratuita en [expo.dev](https://expo.dev) si no tienes una.
2. Instala la CLI y entra a tu cuenta:
   ```bash
   npm install -g eas-cli
   eas login
   ```
3. Si es la primera vez en este proyecto, corre `eas build:configure` (crea/ajusta `app.json` con un `android.package` único, por ejemplo `com.tunombre.dualapp`). Ya se incluye un `eas.json` con un perfil `preview` configurado para generar `.apk` directo (los perfiles por defecto de EAS generan `.aab`, que es lo que pide la Play Store pero no se puede instalar a mano).
4. Compila:
   ```bash
   eas build --platform android --profile preview
   ```
5. Cuando termine, EAS te da un link de descarga (también aparece en tu [dashboard de expo.dev](https://expo.dev)). Descarga el `.apk`, pásalo a tu teléfono e instálalo (Android pedirá habilitar "instalar apps de origen desconocido" la primera vez).

Revisa los límites del plan gratuito de EAS Build en expo.dev antes de compilar, porque pueden cambiar.

## Publicar en GitHub

```bash
git init
git add .
git commit -m "Primera versión"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

El `.gitignore` ya excluye `node_modules`, `.expo`, archivos de firma y los `.apk`/`.aab` compilados (no conviene versionarlos, pesan mucho y se regeneran). Si quieres que la gente pueda descargar el `.apk` sin compilar, súbelo como asset de un **Release** de GitHub (Releases → "Draft a new release" → arrastra el `.apk`), no como archivo del repo.
