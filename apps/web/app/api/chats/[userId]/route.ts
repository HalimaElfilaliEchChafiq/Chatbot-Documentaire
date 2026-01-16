import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params;
  
  try {
    const response = await fetch(`http://127.0.0.1:8000/chats/${userId}`, {
      method: 'GET',
    });

    const data = await response.json();
    
    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Erreur proxy chats:', error);
    return NextResponse.json(
      { error: 'Erreur de connexion au serveur Python' },
      { status: 500 }
    );
  }
}
