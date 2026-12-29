// @ts-nocheck
import multer from 'multer';
import { AsyncResource } from 'node:async_hooks';
import path from 'path';
import fs from 'fs';
import { Request } from 'express';

// Keeps the request's tenant context across multer's asynchronous file handling
const keepContext = (instance: multer.Multer) => {
  const wrap = (method: 'single' | 'array' | 'fields' | 'any' | 'none') =>
    (...args: any[]) => {
      const middleware = (instance[method] as any)(...args);
      return (req: any, res: any, next: any) => middleware(req, res, AsyncResource.bind(next));
    };
  return { single: wrap('single'), array: wrap('array'), fields: wrap('fields'), any: wrap('any'), none: wrap('none') };
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = process.env.UPLOAD_PATH || './uploads';
    // Ensure directory exists
    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  },
});

const fileFilter = (
  req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedTypes = /jpeg|jpg|png|pdf|doc|docx|xls|xlsx|mp4|webm|ogg|mov|mkv/;
  const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
  const extname = allowedTypes.test(ext);
  const mimetype = allowedTypes.test(file.mimetype) || file.mimetype.startsWith('video/');

  if ((mimetype && extname) || file.mimetype.startsWith('video/')) {
    return cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only images, documents, and videos are allowed.'));
  }
};

const uploadMulter = multer({
  storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE || '104857600'), // 100MB default
  },
  fileFilter,
});

const paymentProofFileFilter = (
  req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']);
  if (allowedTypes.has(file.mimetype)) {
    cb(null, true);
    return;
  }
  cb(new Error('Invalid payment proof type. Upload a JPEG, PNG, GIF, WebP, or PDF file.'));
};

// Files kept in memory are stored in the database as data URLs, so cap them well below the disk upload limit
const DB_FILE_SIZE_LIMIT = parseInt(process.env.MAX_DB_FILE_SIZE || '10485760'); // 10MB default

const uploadPaymentProofMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: DB_FILE_SIZE_LIMIT,
  },
  fileFilter: paymentProofFileFilter,
});

const documentFileFilter = (
  req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]);
  if (allowedTypes.has(file.mimetype)) {
    cb(null, true);
    return;
  }
  cb(new Error('Invalid document type. Upload a JPEG, PNG, GIF, WebP, PDF, DOC, or DOCX file.'));
};

// Enrollment documents (certificates, photos, ID proofs) stored in the database
const uploadDocumentMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: DB_FILE_SIZE_LIMIT,
  },
  fileFilter: documentFileFilter,
});

const videoFileFilter = (
  req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedExtensions = new Set(['.mp4', '.webm', '.mov', '.m4v']);
  const allowedMimeTypes = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']);
  const extension = path.extname(file.originalname).toLowerCase();

  if (allowedExtensions.has(extension) && allowedMimeTypes.has(file.mimetype)) {
    cb(null, true);
    return;
  }
  cb(new Error('Invalid video type. Upload an MP4, WebM, MOV, or M4V video.'));
};

// Module videos are stored in the database (see services/fileStorage.ts)
const uploadVideoMulter = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: videoFileFilter,
});

// Study materials (E-Books, video classes) are stored in the database, so they are kept in memory
const uploadMaterialMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: parseInt(process.env.MAX_MATERIAL_FILE_SIZE || '26214400'), // 25MB default
  },
  fileFilter,
});

export const upload = keepContext(uploadMulter);
export const uploadPaymentProof = keepContext(uploadPaymentProofMulter);
export const uploadDocument = keepContext(uploadDocumentMulter);
export const uploadVideo = keepContext(uploadVideoMulter);
export const uploadMaterial = keepContext(uploadMaterialMulter);
