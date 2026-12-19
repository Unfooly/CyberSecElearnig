import { NextRequest } from 'next/server';
import { deleteOrganizationLogo, getOrganizationLogo, uploadOrganizationLogo } from '@/lib/organization-logo-routes';

// Własne logo organizacji (B-242, D-358): wgranie, usunięcie i obraz logo WŁASNEJ organizacji (organizacja z tokenu po stronie API).
export async function POST(request: NextRequest) {
  return uploadOrganizationLogo(request);
}

export async function DELETE() {
  return deleteOrganizationLogo();
}

export async function GET() {
  return getOrganizationLogo();
}
