import type { FlagKeyOf, FlagRegistry, ChurchKeyOf, PublicKeyOf } from './flags';

export const FLAGS = {
  'church-details': { description: 'Datos de la iglesia', scope: 'church' },
  'member-claim': { description: 'Marca de reclamo en trámite en un miembro', scope: 'church' },
  'excel-export': { description: 'Copia de todo en Excel', scope: 'church' },
  'legal-texts': { description: 'Textos legales definitivos y su aceptación', scope: 'church' },
  'public-legal-pages': { description: 'Páginas públicas de los textos legales y de la política de cada iglesia', scope: 'public' },
  'envelope-legend': { description: 'Leyenda del sobre y del sello para imprimir o descargar', scope: 'church' },
  'church-signup': { description: 'Registro público de una iglesia, pendiente hasta activarla', scope: 'public' },
  'first-steps': { description: 'Guía de primeros pasos en Inicio', scope: 'church' },
  'church-withdrawal': { description: 'Aviso al entrar con la fecha del borrado, para una iglesia retirada', scope: 'church' },
  'table-download': { description: 'Descargar en Excel lo filtrado de una tabla', scope: 'church' },
  'password-reset': { description: 'Restablecer la clave olvidada con un enlace por correo', scope: 'public' },
  'offline-mode': { description: 'Usar Alfolí sin conexión y enviar al volver la red', scope: 'church' },
} as const satisfies FlagRegistry;

export type FlagKey = FlagKeyOf<typeof FLAGS>;
export type ChurchFlagKey = ChurchKeyOf<typeof FLAGS>;
export type PublicFlagKey = PublicKeyOf<typeof FLAGS>;
