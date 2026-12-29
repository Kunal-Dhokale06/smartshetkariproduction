import { Response } from 'express';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { prisma } from '../services/prisma.service';
import { s3Service } from '../services/s3.service';
import { env } from '../config/env.config';
import { verifyToken } from '../utils/jwt.util';
import { AppResponse } from '../utils/apiResponse';
import { AuthRequest } from '../types/auth.types';
import { analyzeBillWithGemini } from '../services/gemini-ocr.service';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getServerBaseUrl(req: any): string {
  const rawProto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const protocol = (String(rawProto).split(',')[0] || '').trim() || 'http';
  const rawHost = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:5000';
  const host = (String(rawHost).split(',')[0] || '').trim() || 'localhost:5000';
  return `${protocol}://${host}`;
}

function signBillImageToken(billId: string): string {
  return crypto.createHmac('sha256', env.JWT_SECRET).update(`bill-image:${billId}`).digest('hex');
}

function verifyBillImageToken(billId: string, sig?: string): boolean {
  if (!sig || typeof sig !== 'string') return false;
  const expected = signBillImageToken(billId);
  if (sig.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

function buildPersistentBillImageUrl(req: any, billId: string, storedUrl?: string | null): string | null {
  if (!storedUrl) return null;
  if (storedUrl.startsWith('http://') || storedUrl.startsWith('https://')) {
    return storedUrl;
  }
  const sig = signBillImageToken(billId);
  return `${getServerBaseUrl(req)}/api/v1/bills/${billId}/image?sig=${sig}`;
}

export class BillController {
  /**
   * POST /api/v1/bills/ocr-scan
   * Accept base64 image, run Gemini Vision OCR, return structured bill data.
   * Returns null for fields that cannot be identified — never invents data.
   */
  static async ocrScan(req: AuthRequest, res: Response): Promise<any> {
    try {
      const { imageBase64, mimeType = 'image/jpeg' } = req.body;

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        return AppResponse.error(req, res, 'imageBase64 image data is required', 400);
      }

      // Size guard: 15MB limit
      if (imageBase64.length > 20_000_000) {
        return AppResponse.error(req, res, 'Image is too large. Please upload an image under 15MB.', 400);
      }

      // Process image using Google Gemini Vision API
      const extracted = await analyzeBillWithGemini(imageBase64, mimeType);

      return AppResponse.success(
        req,
        res,
        {
          vendorName: extracted.vendorName,
          vendorPhone: extracted.vendorPhone,
          vendorAddress: extracted.vendorAddress,
          invoiceNumber: extracted.invoiceNumber,
          billDate: extracted.billDate,
          items: extracted.items,
          tax: extracted.tax,
          discount: extracted.discount,
          totalAmount: extracted.totalAmount,
          category: extracted.category,
          rawText: extracted.rawText,
        },
        'Bill scanned and extracted successfully via Gemini Vision'
      );
    } catch (error: any) {
      console.error('Gemini OCR Controller Error:', error);
      return AppResponse.error(req, res, 'Gemini OCR processing failed', 500, error?.message);
    }
  }

  /**
   * POST /api/v1/bills/save
   * Save the OCR result + expense fields to Neon PostgreSQL.
   * Also stores the image file locally in uploads/
   */
  static async save(req: AuthRequest, res: Response): Promise<any> {
    try {
      const userId = req.user!.id;

      const {
        // Image
        imageBase64,
        mimeType = 'image/jpeg',
        // Bill OCR data
        vendorName,
        vendorPhone,
        vendorAddress,
        invoiceNumber,
        billDate,
        totalAmount,
        rawOcrText,
        // Expense fields (farmer can override)
        expenseTitle,
        expenseCategory = 'OTHER',
        expenseCrop,
        expenseCropId,
        expensePaymentMode = 'CASH',
        expenseNotes,
      } = req.body;

      // Validate required fields
      if (!vendorName || !totalAmount || !billDate) {
        return AppResponse.error(req, res, 'vendorName, totalAmount, and billDate are required', 400);
      }
      const parsedTotal = parseFloat(String(totalAmount));
      if (isNaN(parsedTotal) || parsedTotal <= 0) {
        return AppResponse.error(req, res, 'totalAmount must be a positive number', 400);
      }

      // Parse and validate bill date
      const parsedDate = new Date(billDate);
      const validDate = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

      // ── Persist image to S3 (preferred) or Neon PostgreSQL Bytea (never Render ephemeral disk) ──
      let s3KeyUrl: string | null = null;
      let dbImageBuffer: Buffer | null = null;
      let dbMimeType: string | null = null;

      if (imageBase64 && typeof imageBase64 === 'string' && imageBase64.length > 100) {
        const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',').pop()! : imageBase64;
        const safeMime = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
        const ext = safeMime === 'image/png' ? 'png' : 'jpg';
        const buffer = Buffer.from(cleanBase64, 'base64');

        if (s3Service.isConfigured()) {
          const objectKey = `bills/${userId}/bill_${Date.now()}.${ext}`;
          s3KeyUrl = await s3Service.uploadBuffer(objectKey, buffer, safeMime);
        } else {
          dbImageBuffer = buffer;
          dbMimeType = safeMime;
        }
      }

      // ── Create Bill record ─────────────────────────────────────────────
      const createdBill = await prisma.bill.create({
        data: {
          userId,
          vendorName: (vendorName as string).trim(),
          vendorPhone: vendorPhone || null,
          vendorAddress: vendorAddress || null,
          invoiceNumber: invoiceNumber || null,
          totalAmount: parsedTotal,
          billDate: validDate,
          imageUrl: s3KeyUrl,
          imageData: dbImageBuffer,
          imageMimeType: dbMimeType,
          rawOcrText: rawOcrText || null,
          status: 'VERIFIED',
        },
      });

      const persistentImageUrl =
        s3KeyUrl || dbImageBuffer
          ? buildPersistentBillImageUrl(req, createdBill.id, s3KeyUrl || `/api/v1/bills/${createdBill.id}/image`)
          : null;

      const bill =
        !s3KeyUrl && dbImageBuffer
          ? await prisma.bill.update({
              where: { id: createdBill.id },
              data: { imageUrl: `/api/v1/bills/${createdBill.id}/image` },
            })
          : createdBill;

      // ── Resolve crop link for expense ─────────────────────────────────
      let linkedCropId = expenseCropId || null;
      const cropName = expenseCrop || 'General';
      if (!linkedCropId && expenseCrop) {
        const foundCrop = await prisma.crop.findFirst({
          where: { userId, name: { equals: expenseCrop.trim(), mode: 'insensitive' } },
        });
        if (foundCrop) linkedCropId = foundCrop.id;
      }

      // ── Create linked Expense record ──────────────────────────────────
      const title = expenseTitle || `${(vendorName as string).trim()} - Bill #${invoiceNumber || bill.id.slice(0, 8).toUpperCase()}`;
      const categoryNorm = (expenseCategory as string).toUpperCase().replace(/[^A-Z]/g, '_');
      const validCategories = ['FERTILIZER', 'SEEDS', 'PESTICIDE', 'LABOR', 'IRRIGATION', 'MACHINERY', 'TRANSPORT', 'OTHER'];
      const finalCategory = validCategories.includes(categoryNorm) ? categoryNorm : 'OTHER';

      const expense = await prisma.expense.create({
        data: {
          userId,
          cropId: linkedCropId,
          cropName,
          billId: bill.id,
          title,
          amount: parsedTotal,
          category: finalCategory as any,
          paymentMode: (expensePaymentMode as any) || 'CASH',
          date: validDate,
          vendorName: (vendorName as string).trim(),
          receiptUrl: bill.imageUrl,
          notes: expenseNotes || null,
        },
      });

      return AppResponse.created(req, res, {
        bill: {
          id: bill.id,
          vendorName: bill.vendorName,
          invoiceNumber: bill.invoiceNumber,
          totalAmount: Number(bill.totalAmount),
          billDate: bill.billDate.toISOString(),
          imageUrl: persistentImageUrl,
          status: bill.status,
          createdAt: bill.createdAt,
        },
        expense: {
          id: expense.id,
          title: expense.title,
          amount: Number(expense.amount),
          category: expense.category,
          crop: expense.cropName,
          date: expense.date.toISOString().split('T')[0],
          vendorName: expense.vendorName,
          receiptUrl: persistentImageUrl,
          createdAt: expense.createdAt,
        },
      }, 'Bill and expense saved successfully');
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to save bill and expense', 500, error?.message);
    }
  }

  /**
   * GET /api/v1/bills
   * List all bills for the authenticated farmer
   */
  static async list(req: AuthRequest, res: Response): Promise<any> {
    try {
      const userId = req.user!.id;

      const bills = await prisma.bill.findMany({
        where: { userId },
        orderBy: { billDate: 'desc' },
        include: {
          expenses: {
            select: { id: true, title: true, amount: true, category: true },
          },
        },
      });

      const formatted = bills.map((b) => ({
        id: b.id,
        vendorName: b.vendorName,
        vendorPhone: b.vendorPhone,
        invoiceNumber: b.invoiceNumber,
        totalAmount: Number(b.totalAmount),
        billDate: b.billDate.toISOString(),
        imageUrl: b.imageUrl || (b as any).imageData
          ? buildPersistentBillImageUrl(req, b.id, b.imageUrl || `/api/v1/bills/${b.id}/image`)
          : null,
        status: b.status,
        expenses: b.expenses.map((e) => ({
          ...e,
          amount: Number(e.amount),
        })),
        createdAt: b.createdAt,
      }));

      return AppResponse.success(req, res, { items: formatted, count: formatted.length }, 'Bills retrieved successfully');
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to fetch bills', 500, error?.message);
    }
  }

  /**
   * GET /api/v1/bills/:id/image
   * Serve persistent bill image from S3 or Neon PostgreSQL Bytea.
   */
  static async getImage(req: AuthRequest, res: Response): Promise<any> {
    try {
      const { id } = req.params;
      const sig = typeof req.query.sig === 'string' ? req.query.sig : undefined;

      if (!id || !UUID_REGEX.test(id)) {
        return AppResponse.error(req, res, 'Bill not found', 404);
      }

      let authorizedUserId: string | null = null;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const decoded = verifyToken(authHeader.split(' ')[1] || '');
        if (decoded?.userId) authorizedUserId = decoded.userId;
      }

      const hasValidSig = verifyBillImageToken(id, sig);
      if (!hasValidSig && !authorizedUserId) {
        return AppResponse.error(req, res, 'Authentication required', 401);
      }

      const bill = await prisma.bill.findUnique({
        where: { id },
        select: { id: true, userId: true, imageUrl: true, imageData: true, imageMimeType: true },
      });

      if (!bill) {
        return AppResponse.error(req, res, 'Bill not found', 404);
      }
      if (!hasValidSig && bill.userId !== authorizedUserId) {
        return AppResponse.error(req, res, 'Unauthorized', 403);
      }

      if (bill.imageUrl?.startsWith('s3://') && s3Service.isConfigured()) {
        const key = bill.imageUrl.slice('s3://'.length);
        const obj = await s3Service.getObjectBuffer(key);
        res.setHeader('Content-Type', obj.contentType || bill.imageMimeType || 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=86400');
        return res.send(obj.buffer);
      }

      if (bill.imageData) {
        res.setHeader('Content-Type', bill.imageMimeType || 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=86400');
        return res.send(Buffer.from(bill.imageData));
      }

      // Backward compatibility for any legacy local /uploads/ path if present
      if (bill.imageUrl?.startsWith('/uploads/')) {
        const localPath = path.join(process.cwd(), bill.imageUrl);
        if (fs.existsSync(localPath)) {
          return res.sendFile(localPath);
        }
      }

      return AppResponse.error(req, res, 'Bill image not available', 404);
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to load bill image', 500, error?.message);
    }
  }

  /**
   * DELETE /api/v1/bills/:id
   * Delete a bill (also removes associated persistent S3 object if stored in S3)
   */
  static async remove(req: AuthRequest, res: Response): Promise<any> {
    try {
      const userId = req.user!.id;
      const { id } = req.params;

      const existing = await prisma.bill.findFirst({ where: { id, userId } });
      if (!existing) {
        return AppResponse.error(req, res, 'Bill not found or unauthorized', 404);
      }

      if (existing.imageUrl?.startsWith('s3://') && s3Service.isConfigured()) {
        await s3Service.deleteObject(existing.imageUrl.slice('s3://'.length)).catch(() => {});
      } else if (existing.imageUrl?.startsWith('/uploads/')) {
        const localPath = path.join(process.cwd(), existing.imageUrl);
        try { if (fs.existsSync(localPath)) fs.unlinkSync(localPath); } catch { /* ignore */ }
      }

      // Unlink expense billId references before deleting
      await prisma.expense.updateMany({
        where: { billId: id, userId },
        data: { billId: null },
      });

      await prisma.bill.delete({ where: { id } });

      return AppResponse.success(req, res, { id }, 'Bill deleted successfully');
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to delete bill', 500, error?.message);
    }
  }
}
