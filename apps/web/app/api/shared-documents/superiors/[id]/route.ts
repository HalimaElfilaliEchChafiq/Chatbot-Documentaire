import { NextRequest, NextResponse } from 'next/server';

const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000';

/**
 * GET /api/shared-documents/superiors/[id] - Documents partagés par les supérieurs
 */
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;

  try {
    const response = await fetch(`${PYTHON_API_URL}/shared-documents/superiors/${id}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error || 'Erreur lors de la récupération des documents partagés' },
        { status: response.status }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Erreur récupération documents partagés (supérieurs):', error);
    return NextResponse.json(
      { error: 'Erreur serveur lors de la récupération des documents partagés' },
      { status: 500 }
    );
  }
}
