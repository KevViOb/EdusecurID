<p align="center"><img src="public/logo-edusecurid.png" alt="EduSecurID" width="380"></p>

<h3 align="center">Emisión y verificación de títulos académicos con criptografía aplicada</h3>

<p align="center">
<img alt="React 19" src="https://img.shields.io/badge/React-19-2563eb">
<img alt="Vite" src="https://img.shields.io/badge/Vite-8-6d28d9">
<img alt="Netlify Functions" src="https://img.shields.io/badge/Netlify-Functions-0f766e">
<img alt="Supabase Postgres" src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-15803d">
<img alt="WebCrypto" src="https://img.shields.io/badge/WebCrypto-RSA%20%7C%20AES--GCM%20%7C%20SHA--512-b45309">
</p>

Cada título lleva un código QR. Cualquier persona puede abrirlo y comprobar, sin tener cuenta, que las dos firmas son válidas y que el PDF no fue alterado. Proyecto final del curso de Criptografía.

**Autor:** Kevin Villalobos ([@KevViOb](https://github.com/KevViOb)) · **Coautora:** Malory Fallas ([@mafallas](https://github.com/mafallas))

**Uso de IA:** desarrollo asistido por IA (Claude Code), con requisitos, decisiones de diseño y validación a cargo del equipo.

![Pantalla de inicio de EduSecurID](docs/readme/portada.png)

## El recorrido en imágenes

**1. El Director emite el título.** El servidor genera el PDF, calcula su SHA-512 y lo guarda cifrado.

![El Director genera un título](docs/readme/1_emitir.png)

**2. El Profesor lo aprueba** con su firma manuscrita y su PIN, y el navegador firma con RSA. Después aprueba el Director.

![El Profesor aprueba con su firma](docs/readme/2_aprobar.png)

**3. El estudiante descarga su PDF con código QR.** Ejemplo generado con el código de este repositorio y datos ficticios:

![PDF del título con código QR](docs/readme/titulo_emitido.jpg)

**4. Cualquiera lo verifica.** Si el PDF cambia, aunque sea un byte, se rechaza.

| PDF original | PDF alterado |
|---|---|
| ![Título válido](docs/readme/3_valido.png) | ![PDF alterado, rechazado](docs/readme/4_alterado.png) |

**5. Todo queda en una bitácora encadenada** que el Auditor puede comprobar.

![Bitácora con la cadena íntegra](docs/readme/5_bitacora.png)

Las capturas son del recorrido de la demo en un entorno local de pruebas. Hay más en [docs/capturas](docs/capturas).

## Lo más destacado

- **Firmas generadas en el navegador:** los pares RSA se crean con WebCrypto y la llave privada se guarda cifrada con el PIN de quien firma. El servidor no la recibe en claro.
- **Aprobación en dos pasos y por dos personas:** Profesor (firma manuscrita) y Director (rostro), cada uno con su PIN.
- **Detección de alteraciones:** el SHA-512 del PDF se compara con el que se firmó.
- **Auditoría:** bitácora de solo inserción, encadenada con SHA-512.
- **Defensas en el servidor:** Row Level Security, validación de entradas con Zod, bloqueo por intentos fallidos, sesiones registradas y cabeceras de seguridad (CSP, HSTS).
- **Pruebas en cuatro niveles:** unitarias, integración, SQL y recorrido completo en el navegador.

> **Alcance:** es un proyecto académico. RSA de 1024 bits fue un requisito del curso y **no es una recomendación actual** (en producción serían 3072 bits o curvas elípticas). La biometría es simple y no detecta vida. Ver las [deficiencias conocidas](docs/deficiencias.md).

> **Sobre las claves:** este repositorio no contiene credenciales reales. Las claves, contraseñas y PIN de `.env.example` y de las pruebas son ficticios, puestos así por seguridad.

## Arquitectura

![Arquitectura criptográfica](docs/diagramas/02_arquitectura_criptografica.png)

## Cómo funciona

- El **Director** genera el título desde una plantilla. El servidor crea el PDF con QR, calcula su SHA-512 y lo guarda cifrado como `.esid`.
- El **Profesor** lo aprueba con su firma manuscrita y su PIN, que firma con RSA 1024 (A1).
- El **Director** lo aprueba con su rostro y su PIN, que firma con RSA 1024 (A2).
- El **Estudiante** descarga su PDF. Cualquiera verifica el QR en `/verificar/<código>`: el navegador comprueba el SHA-512 y las dos firmas.
- El **Auditor** entra con contraseña, voz y su PIN, que firma un reto RSA 1024 (A3). Ve la bitácora encadenada, crea usuarios, recupera contraseñas, desbloquea cuentas, ajusta umbrales y revoca títulos.

## Criptografía

| Pieza | Qué se usa |
|---|---|
| 2 simétricas | S1 contraseña y S2 PIN: PBKDF2-SHA-512 con **1.200.000** iteraciones, luego AES-256-GCM |
| 3 asimétricas | RSA **1024** (firma, rostro y voz), RSASSA-PKCS1-v1_5 + SHA-512 |
| Hash | SHA-512 del PDF, del contenido y de la cadena de la bitácora |
| Clave maestra | 1024 bits con HKDF-SHA-512, de la que salen las claves de plantillas, PDF y datos |
| Extensión propia | `.esid`, que reemplaza a `.edwenc` |

## Estructura

```
netlify/functions/   14 funciones /api/* (login, login-voz, títulos, auditor…)
netlify/lib/         criptografía, sesión, biometría, PDF, validación
src/                 React + Vite (diseño neobrutalista, opción 5)
supabase/migrations/ 0001 tablas · 0002 funciones y triggers · 0003 RLS · 0004 semillas
scripts/             sembrar demo, servidor local, recursos del PDF, pruebas
pruebas/             unitarias · integración (Supabase real) · e2e (Chrome) · sql
docs/                manual de despliegue, deficiencias, diagramas y capturas
```

## Ejecutar en local

Requisitos: Node 20 o superior, y Docker para el Supabase local.

```bash
npm install
npx supabase start -x studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor,postgres-meta,mailpit
cp .env.example .env        # reemplazar los valores ficticios (datos de `npx supabase status`)
npm run sembrar             # usuarios de demostración
node --env-file=.env scripts/servidor-local.mjs   # http://localhost:8888
```

## Pruebas

| Comando | Qué prueba | Resultado |
|---|---|---|
| `npm run prueba` | 17 unitarias: PBKDF2, HKDF, `.esid`, RSA navegador↔Node, biometría y PDF determinista | ✅ |
| `scripts/probar-integracion-local.sh` | 14 de integración contra Supabase real: todo el flujo de la demo, 409, contingencia, bloqueo en paralelo, RLS y sesiones no emitidas | ✅ |
| `PGHOST=… scripts/probar-sql-local.sh` | Migraciones y RLS en un Postgres limpio | ✅ |
| `node --env-file=.env pruebas/e2e/demo.e2e.mjs voz.wav capturas/` | Recorrido de la demo en Chrome | ✅ 11/11 |

Para desplegar, ver [docs/manual-despliegue.md](docs/manual-despliegue.md).

## Más diagramas

<details>
<summary>Casos de uso, flujo de aprobación y modelo de datos</summary>

![Casos de uso](docs/diagramas/01_casos_de_uso.png)
![Flujo de aprobación y emisión](docs/diagramas/03_flujo_aprobacion_emision.png)
![Modelo de datos](docs/diagramas/04_modelo_de_datos.png)

</details>

## Créditos

Modelos y librería de rostro: [@vladmandic/face-api](https://github.com/vladmandic/face-api) (MIT). Las tipografías incluidas se distribuyen bajo la SIL Open Font License.
