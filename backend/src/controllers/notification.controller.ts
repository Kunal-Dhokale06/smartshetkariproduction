import { Response } from 'express';
import { prisma } from '../services/prisma.service';
import { AppResponse } from '../utils/apiResponse';
import { AuthRequest } from '../types/auth.types';

export class NotificationController {
  /**
   * List notifications for the authenticated farmer along with unread count.
   * GET /api/v1/notifications
   */
  static async list(req: AuthRequest, res: Response): Promise<any> {
    try {
      const userId = req.user!.id;
      const limit = Math.min(parseInt(String(req.query.limit || '30'), 10) || 30, 100);

      const [items, unreadCount] = await Promise.all([
        prisma.notification.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: limit,
        }),
        prisma.notification.count({
          where: { userId, isRead: false },
        }),
      ]);

      return AppResponse.success(
        req,
        res,
        { items, unreadCount },
        'Notifications retrieved successfully'
      );
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to fetch notifications', 500, error?.message);
    }
  }

  /**
   * Mark a single notification as read.
   * PATCH /api/v1/notifications/:id/read
   */
  static async markRead(req: AuthRequest, res: Response): Promise<any> {
    try {
      const userId = req.user!.id;
      const { id } = req.params;

      const existing = await prisma.notification.findFirst({
        where: { id, userId },
      });

      if (!existing) {
        return AppResponse.error(req, res, 'Notification not found', 404);
      }

      const updated = await prisma.notification.update({
        where: { id },
        data: { isRead: true },
      });

      return AppResponse.success(req, res, updated, 'Notification marked as read');
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to mark notification as read', 500, error?.message);
    }
  }

  /**
   * Mark all notifications as read for the authenticated farmer.
   * PATCH /api/v1/notifications/read-all
   */
  static async markAllRead(req: AuthRequest, res: Response): Promise<any> {
    try {
      const userId = req.user!.id;

      await prisma.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
      });

      return AppResponse.success(req, res, { unreadCount: 0 }, 'All notifications marked as read');
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to update notifications', 500, error?.message);
    }
  }
}
