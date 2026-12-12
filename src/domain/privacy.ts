export type Role = 'TREASURER' | 'PASTOR';

export const PRIVACY_NOTICE_VERSION = '2026-12-provisional';

export const PRIVACY_NOTICE = {
  title: 'Aviso de privacidad',
  provisional: true,
  sections: [
    {
      title: 'Responsable de los datos',
      body: 'La iglesia es la responsable de los datos personales de sus miembros que se registran en Alfolí. Alfolí es la herramienta con la que la iglesia lleva su libro; no es dueña de esos datos ni los usa para otro fin.',
    },
    {
      title: 'Autorización de los miembros',
      body: 'Antes de registrar los datos de un miembro, el tesorero debe contar con su autorización por escrito. Desde Alfolí puede descargar la plantilla para que cada miembro la firme.',
    },
    {
      title: 'Datos en la bitácora',
      body: 'La bitácora es un registro de solo agregar: sirve para que la iglesia pueda demostrar quién hizo qué y cuándo. Los datos de miembros que queden en la bitácora no se pueden borrar ni modificar después, ni siquiera si el miembro lo pide. Por eso la bitácora guarda solo lo necesario para identificar al miembro.',
    },
    {
      title: 'Quién puede ver los datos',
      body: 'Solo el tesorero y los pastores de la iglesia, con su propio usuario. Los datos de una iglesia nunca se muestran a otra.',
    },
  ],
} as const;

export function mustAcceptPrivacyNotice(role: Role, acceptedVersion: string | null): boolean {
  return role === 'TREASURER' && acceptedVersion !== PRIVACY_NOTICE_VERSION;
}

export type AuthorizationTemplate = { fileName: string; content: string };

export function authorizationTemplate(churchName: string): AuthorizationTemplate {
  const line = '________________________________';
  const content = [
    'TEXTO PROVISIONAL: este documento se reemplazará por el texto legal definitivo.',
    '',
    'AUTORIZACIÓN PARA EL TRATAMIENTO DE DATOS PERSONALES',
    '',
    `Yo autorizo a ${churchName}, responsable de mis datos personales, para que los registre y use en su contabilidad y en la administración de la iglesia, de acuerdo con su aviso de privacidad.`,
    '',
    'Entiendo que los datos registrados en la bitácora no se pueden borrar ni modificar después.',
    '',
    `Nombre completo: ${line}`,
    '',
    `Documento de identidad: ${line}`,
    '',
    `Firma: ${line}`,
    '',
    `Fecha: ${line}`,
    '',
  ].join('\n');
  return { fileName: 'autorizacion-tratamiento-datos.txt', content };
}
