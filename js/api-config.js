/**
 * api-config.js
 * URL base de la API propia (backend Node.js en tu servidor).
 * Al usar una ruta relativa ('/api'), funciona automáticamente en cualquier
 * dominio/host desde el que se sirva la app (nginx hace de proxy hacia el
 * backend Node en esa misma ruta), sin tener que tocar este archivo.
 *
 * Si tu backend estuviera en un host distinto al de los archivos estáticos,
 * cambia esto por la URL completa, p. ej.:
 *   const API_BASE = 'https://pirateserver.tu-tailnet.ts.net/api';
 */
const API_BASE = '/api';
window.API_BASE = API_BASE;
