export function POST(_request: Request, _context: { params: Promise<{ id: string }> }): Promise<Response> {
  return Promise.resolve(new Response(null, { status: 501 }));
}
