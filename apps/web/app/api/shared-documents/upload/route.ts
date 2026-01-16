import { NextRequest, NextResponse } from 'next/server';

const PYTHON_API_URL = process.env.PYTHON_API_URL || 'http://localhost:8000';

/**
 * POST /api/shared-documents/upload - Upload un document partagé
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();

    const response = await fetch(`${PYTHON_API_URL}/shared-documents/upload`, {
      method: 'POST',
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error || "Erreur lors de l'upload du document partagé" },
        { status: response.status }
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error('Erreur upload document partagé:', error);
    return NextResponse.json(
      { error: "Erreur serveur lors de l'upload du document partagé" },
      { status: 500 }
    );
  }
}
