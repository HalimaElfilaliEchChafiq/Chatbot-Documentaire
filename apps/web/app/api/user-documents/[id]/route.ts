import { NextRequest, NextResponse } from 'next/server';

const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000';

/**
 * GET /api/user-documents/[id] - Récupère les documents d'un utilisateur
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;

  try {
    const response = await fetch(`${PYTHON_API_URL}/user-documents/${id}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error || 'Erreur lors de la récupération des documents' },
        { status: response.status }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Erreur récupération documents:', error);
    return NextResponse.json(
      { error: 'Erreur serveur lors de la récupération des documents' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/user-documents/[id] - Supprime un document
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;

  try {
    const response = await fetch(`${PYTHON_API_URL}/user-documents/${id}`, {
      method: 'DELETE',
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error || 'Erreur lors de la suppression du document' },
        { status: response.status }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Erreur suppression document:', error);
    return NextResponse.json(
      { error: 'Erreur serveur lors de la suppression du document' },
      { status: 500 }
    );
  }
}
