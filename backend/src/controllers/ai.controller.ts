import { Request, Response } from 'express';
import { askGeminiAgronomist } from '../services/gemini-chat.service';
import { AppResponse } from '../utils/apiResponse';
import { prisma } from '../services/prisma.service';
import { verifyToken } from '../utils/jwt.util';
import { AuthRequest } from '../types/auth.types';

function extractOptionalUserId(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.split(' ')[1];
  if (!token) return null;
  const decoded = verifyToken(token);
  return decoded?.userId || null;
}

export class AiController {
  /**
   * Ask SmartShetkari AI Assistant powered by Google Gemini.
   * Persists conversation messages to PostgreSQL when an auth token is supplied.
   * POST /api/v1/ai/chat
   */
  static async chat(req: Request, res: Response): Promise<Response> {
    try {
      const { message, language = 'mr', context } = req.body;

      if (!message || typeof message !== 'string' || message.trim().length === 0) {
        return AppResponse.error(req, res, 'Question / message is required', 400);
      }

      const trimmedQuery = message.trim();
      const answer = await askGeminiAgronomist(trimmedQuery, language, context);

      const userId = extractOptionalUserId(req);
      if (userId) {
        try {
          let conversation = await prisma.aIConversation.findFirst({
            where: { userId },
            orderBy: { updatedAt: 'desc' },
          });
          if (!conversation) {
            conversation = await prisma.aIConversation.create({
              data: { userId, language },
            });
          }
          await prisma.$transaction([
            prisma.aIMessage.create({
              data: {
                conversationId: conversation.id,
                sender: 'USER',
                content: trimmedQuery,
              },
            }),
            prisma.aIMessage.create({
              data: {
                conversationId: conversation.id,
                sender: 'ASSISTANT',
                content: answer,
              },
            }),
          ]);
        } catch (dbErr) {
          console.warn('[AiController] Failed to persist chat history:', dbErr);
        }
      }

      return AppResponse.success(
        req,
        res,
        {
          answer,
          query: trimmedQuery,
          language,
          timestamp: new Date().toISOString(),
        },
        'AI response generated successfully'
      );
    } catch (error: any) {
      console.error('[AiController] Error:', error);
      return AppResponse.error(req, res, 'Failed to process AI query', 500, error?.message);
    }
  }

  /**
   * Retrieve persisted AI chat messages for the authenticated farmer.
   * GET /api/v1/ai/history
   */
  static async history(req: AuthRequest, res: Response): Promise<Response> {
    try {
      const userId = req.user!.id;
      const conversation = await prisma.aIConversation.findFirst({
        where: { userId },
        orderBy: { updatedAt: 'desc' },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
            take: 100,
          },
        },
      });

      return AppResponse.success(
        req,
        res,
        { messages: conversation?.messages || [] },
        'AI chat history retrieved'
      );
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to load AI chat history', 500, error?.message);
    }
  }

  /**
   * Clear persisted AI chat history for the authenticated farmer.
   * DELETE /api/v1/ai/history
   */
  static async clearHistory(req: AuthRequest, res: Response): Promise<Response> {
    try {
      const userId = req.user!.id;
      await prisma.aIConversation.deleteMany({ where: { userId } });
      return AppResponse.success(req, res, null, 'AI chat history cleared');
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to clear AI chat history', 500, error?.message);
    }
  }
}
