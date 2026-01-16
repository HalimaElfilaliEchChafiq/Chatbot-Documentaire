import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge';

export async function GET(
  req: NextRequest,
  { params }: { params: { chatId: string } }
) {
  try {
    const chatId = params.chatId;
    const response = await fetch(`http://127.0.0.1:8000/chat/${chatId}`, {
      method: 'GET',
    });

    const data = await response.json();
    
    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Erreur proxy chat:', error);
    return NextResponse.json(
      { error: 'Erreur de connexion au serveur Python' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { chatId: string } }
) {
  try {
    const chatId = params.chatId;
    const response = await fetch(`http://127.0.0.1:8000/chat/${chatId}`, {
      method: 'DELETE',
    });

    const data = await response.json();
    
    if (!response.ok) {
      return NextResponse.json(data, { status: response.status });
    }

    return NextResponse.json(data);
  } catch (error: any) {
    console.error('Erreur proxy delete chat:', error);
    return NextResponse.json(
      { error: 'Erreur de connexion au serveur Python' },
      { status: 500 }
    );
  }
}
