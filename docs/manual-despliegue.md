# Manual de despliegue de EduSecurID

Todo es gratuito (Supabase Free + Netlify Free) · Tiempo estimado: 45 minutos.

Vas a necesitar una computadora con **Node.js 20 o superior** ([nodejs.org](https://nodejs.org), versión LTS), **git** y una cuenta en [supabase.com](https://supabase.com) y otra en [netlify.com](https://www.netlify.com). Puedes entrar a las dos con GitHub o con tu correo.

> Regla de oro: los valores secretos (`SUPABASE_SECRET_KEY`, `ESID_CLAVE_MAESTRA`, `ESID_SECRETO_PRESESION`) **solo** se pegan en Netlify y en tu `.env` local. Nunca van en el chat, en capturas ni en el repositorio.

---

## Paso 1. Clonar e instalar

```bash
git clone https://github.com/KevViOb/EdusecurID.git edusecurid
cd edusecurid
npm install
```

Si `npm install` termina sin errores rojos, sigue.

## Paso 2. Crear el proyecto de Supabase

1. En el panel de Supabase, pulsa **New project**. Nombre: `edusecurid`. Ponle una contraseña de base de datos fuerte y guárdala. Región: **East US**, que es la más cercana a Costa Rica. Plan **Free**.
2. Espera unos 2 minutos a que el proyecto quede listo.
3. Abre **SQL Editor → New query** y ejecuta, **en este orden y de a uno**, el contenido de:
   1. `supabase/migrations/0001_esquema.sql`
   2. `supabase/migrations/0002_funciones.sql`
   3. `supabase/migrations/0003_rls.sql`
   4. `supabase/migrations/0004_semillas.sql`

   Cada uno debe terminar con «Success. No rows returned».
4. Comprueba que todo quedó bien:
   - **Table Editor**: deben aparecer 11 tablas (`perfiles`, `credenciales`, `titulos`, `bitacora`, etc.).
   - **Storage**: debe aparecer el bucket `titulos-esid`, marcado como privado.
5. **Authentication → Sign In / Providers**:
   - Desactiva **Allow new users to sign up**. Así nadie crea cuentas por su cuenta: solo el Auditor puede.
   - Deja activado el proveedor **Email**. El sistema lo usa por dentro para emitir la sesión sin mandar correos.
6. **Project Settings → API Keys**: copia la **Project URL**, la **Publishable key** (`sb_publishable_…`) y la **Secret key** (`sb_secret_…`).

> Si tienes la CLI y prefieres no copiar y pegar SQL: `npx supabase login`, luego `npx supabase link --project-ref <ref>` y `npx supabase db push`. El resultado es el mismo.

## Paso 3. Generar los dos secretos propios

En la carpeta del proyecto:

```bash
node -e "console.log(require('crypto').randomBytes(128).toString('hex'))"   # ESID_CLAVE_MAESTRA (1024 bits)
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"    # ESID_SECRETO_PRESESION
```

Guárdalos en un lugar seguro. **Si pierdes la clave maestra, los PDF y las plantillas biométricas ya guardados no se pueden descifrar.**

## Paso 4. Crear el sitio en Netlify y desplegar

Con la CLI de Netlify:

```bash
npx netlify-cli login                 # abre el navegador para autorizar
npx netlify-cli sites:create --name <tu-sitio>   # si el nombre está ocupado, elige otro
npx netlify-cli link --name <tu-sitio>
```

Carga las variables de entorno. Cambia `<…>` por tus valores y usa la URL real del sitio, sin barra final:

```bash
npx netlify-cli env:set VITE_SUPABASE_URL "<Project URL>"
npx netlify-cli env:set VITE_SUPABASE_PUBLISHABLE_KEY "<sb_publishable_…>"
npx netlify-cli env:set SUPABASE_URL "<Project URL>"
npx netlify-cli env:set SUPABASE_SECRET_KEY "<sb_secret_…>" --secret
npx netlify-cli env:set ESID_CLAVE_MAESTRA "<256 caracteres hex>" --secret
npx netlify-cli env:set ESID_SECRETO_PRESESION "<128 caracteres hex>" --secret
npx netlify-cli env:set SITIO_URL "https://<tu-sitio>.netlify.app"
```

Despliega. Este comando compila el frontend y empaqueta las 14 funciones:

```bash
npx netlify-cli deploy --build --prod
```

Al final aparece **Website URL**. Ábrela: debe salir la pantalla «Títulos que nadie puede falsificar».

> Otra opción: hacer un fork del repositorio y, en Netlify, usar **Add new site → Import an existing project**. Las variables se cargan igual en **Site configuration → Environment variables**. No uses «arrastrar la carpeta dist», porque así no se despliegan las funciones.

## Paso 5. Crear los usuarios de demostración

Copia `.env.example` como `.env` en tu computadora y llena las líneas de Supabase con los datos del paso 2. Llena también las de `DEMO_*`. Pon las contraseñas **entre comillas** y que tengan 12 caracteres o más, con mayúscula, minúscula, número y símbolo. Ejemplo de formato (no uses estas):

```
DEMO_CLAVE_AUDITOR="Ejemplo#Auditor2026"
DEMO_NOMBRE_PROFESOR="Kevin Villalobos"
DEMO_NOMBRE_DIRECTOR="Malory Fallas"
```

Luego:

```bash
npm run sembrar
```

Se crean `auditor.demo@…`, `profesor.demo@…`, `director.demo@…` y `estudiante.demo@…` con contraseña **temporal** (el primer ingreso obliga a cambiarla). La consola imprime una tabla con cada correo y su temporal; si una línea `DEMO_CLAVE_*` quedó vacía, la siembra genera una y la muestra ahí. Los nombres del Profesor y del Director quedan en la plantilla del título.

## Paso 6. Primer ingreso de cada rol interno (una sola vez)

Hazlo desde la computadora y el navegador que se van a usar en la demo, **con cámara y micrófono**:

| Rol | Qué registra | Dónde |
|---|---|---|
| Auditor | 3 grabaciones de voz de 3 s + PIN (6 a 12 dígitos) | Entra con contraseña; el sistema lo lleva solo a «Registro de voz» |
| Profesor | 3 firmas en el lienzo + PIN | «Registro de firma manuscrita» |
| Director | 3 capturas de rostro + PIN | «Registro de rostro» |

Cada registro genera el par **RSA 1024** en el navegador y cifra la llave privada con el PIN. **El PIN no se puede recuperar**: si se olvida, hay que borrar ese usuario y crearlo de nuevo.

## Paso 7. Prueba de humo (10 minutos)

1. Auditor: sale contraseña → voz → PIN → Bitácora. Pulsa **Verificar cadena**: debe decir «íntegra».
2. Auditor → **Usuarios**: crea un estudiante de prueba. Anota la contraseña temporal.
3. Entra como ese estudiante: debe pedir el cambio de contraseña.
4. Director → **Generar título** para ese estudiante: aparece el SHA-512.
5. Profesor → Bandeja → **Aprobar con firma**.
6. Director → Bandeja → **Aprobar con rostro**.
7. Estudiante → **Descargar PDF** → **Verificar**: «✓ TÍTULO VÁLIDO». Arrastra el PDF: «el archivo es el original».
8. Escanea el QR del PDF con un teléfono: abre la misma verificación.

Si todo sale bien, revoca ese título de prueba en Auditor → Títulos.

## Día de la demo

- **Una hora antes**: entra a Supabase y a la URL del sitio. El plan gratis pausa el proyecto tras 7 días sin uso, así que úsalo también algún día de esa semana.
- Abre una pestaña extra con la sesión del Auditor ya iniciada (plan B si falla la voz).
- Ten listo un PDF alterado. Con cualquier editor de PDF, cambia una letra de un título descargado y guárdalo.
- Si la cámara o el micrófono fallan dos veces al aprobar, el sistema ofrece **Aprobar por contingencia**. Ese botón pide solo el PIN y la firma RSA, y deja la contingencia marcada en la bitácora.
- Los umbrales (firma 35 %, rostro 50 %, voz 40 %) se ajustan con **+** y **−** en Auditor → Umbrales.

## Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| «Falta la variable de entorno …» en el log de la función | Falta esa variable en Netlify. Cárgala y vuelve a desplegar. |
| «ESID_CLAVE_MAESTRA debe tener 256 caracteres» | Se copió mal la clave. Debe ser hexadecimal de 256 caracteres. |
| El login responde «Ocurrió un error inesperado» | Revisa en Netlify **Logs → Functions → login**. Casi siempre es la URL o la llave secreta de Supabase. |
| El QR abre `localhost` | `SITIO_URL` quedó mal. Corrígela, vuelve a desplegar y genera un título nuevo: el QR se imprime al crear el PDF. |
| La cámara o el micrófono no se activan | El sitio debe abrirse por `https` y hay que aceptar los permisos del navegador. |
| «Su sesión ya no es válida» | Se recuperó o cambió la contraseña, o la cuenta se bloqueó. Hay que entrar de nuevo. |
| El proyecto de Supabase dice «Paused» | Pulsa **Restore project** y espera unos 2 minutos. |

## Si se filtra un secreto

- **Secret key de Supabase**: en Project Settings → API Keys, revócala y crea otra. Actualízala en Netlify y vuelve a desplegar.
- **ESID_SECRETO_PRESESION**: genera otro, actualízalo y vuelve a desplegar. Solo invalida los ingresos que estén a medias.
- **ESID_CLAVE_MAESTRA**: los PDF `.esid` y las plantillas cifradas dependen de ella. Para la demo, lo más simple es crear un proyecto de Supabase nuevo, repetir los pasos 2 a 6 con una clave nueva y volver a emitir los títulos.

## Comprobación local (opcional, para quien programe)

Con Docker instalado: `npx supabase start`, luego `scripts/probar-integracion-local.sh` (14 pruebas) y `npm run prueba` (17 pruebas).
