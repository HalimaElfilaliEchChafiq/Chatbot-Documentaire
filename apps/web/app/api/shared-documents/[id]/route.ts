import { NextRequest, NextResponse } from 'next/server';

const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000';

/**
 * DELETE /api/shared-documents/[id] - Supprime un document partagé (owner only)
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;
  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('user_id');

  if (!userId) {
    return NextResponse.json({ error: 'Missing user_id' }, { status: 400 });
  }

  try {
    const response = await fetch(
      `${PYTHON_API_URL}/shared-documents/${id}?user_id=${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    );

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error || 'Erreur lors de la suppression du document partagé' },
        { status: response.status }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Erreur suppression document partagé:', error);
    return NextResponse.json(
      { error: 'Erreur serveur lors de la suppression du document partagé' },
      { status: 500 }
    );
  }
}
