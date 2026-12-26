import { type Request, type Response, type NextFunction } from 'express';
import { isValidObjectId } from 'mongoose';
import Report from '../models/Report.js';
import User from '../models/User.js';
import Comment from '../models/Comment.js';
import { verifyEmailTransport } from '../services/emailService.js';
import { deleteCloudinaryAssets } from '../config/cloudinary.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { escapeRegex } from '../utils/regex.js';
export async function getDashboard(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const totalReports = await Report.countDocuments();

const pending = await Report.countDocuments({
  status: 'pending',
});

const resolved = await Report.countDocuments({
  status: 'resolved',
});

const rejected = await Report.countDocuments({
  status: 'rejected',
});

const highPriority = await Report.countDocuments({
  priority: 'high',
});

const duplicates = await Report.countDocuments({
  isDuplicate: true,
});

const totalUsers = await User.countDocuments();

const totalComments = await Comment.countDocuments();

res.status(200).json({
  success: true,
  data: {
    totalReports,
    pending,
    resolved,
    rejected,
    highPriority,
    duplicates,
    totalUsers,
    totalComments,
  },
});

  } catch (error) {
    next(error);
  }
}

// =======================================================
// GET ALL USERS
// =======================================================

export async function getAllUsers(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { page, limit, skip } = parsePagination(
      req.query as Record<string, unknown>,
      { defaultLimit: 25, maxLimit: 100 },
    );

    const filter: Record<string, unknown> = {};
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    if (role && ['citizen', 'moderator', 'admin'].includes(role)) {
      filter.role = role;
    }
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    if (search) {
      const safe = escapeRegex(search);
      filter.$or = [
        { fullName: { $regex: safe, $options: 'i' } },
        { email: { $regex: safe, $options: 'i' } },
      ];
    }

    const total = await User.countDocuments(filter);
    const users = await User.find(filter)
      .select("-password")
      .sort({
        createdAt: -1,
      })
      .skip(skip)
      .limit(limit);

    res.status(200).json({
      success: true,
      data: {
        users,
        count: total,
        pagination: buildPaginationMeta(page, limit, total),
      },
    });
  } catch (error) {
    next(error);
  }
}

// =======================================================
// GET ALL REPORTS
// =======================================================

export async function getAllReports(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { page, limit, skip } = parsePagination(
      req.query as Record<string, unknown>,
      { defaultLimit: 25, maxLimit: 100 },
    );

    const filter: Record<string, unknown> = {};
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    if (status && ['pending', 'in-progress', 'resolved', 'rejected'].includes(status)) {
      filter.status = status;
    }
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    if (category) {
      filter.category = category;
    }
    const priority = typeof req.query.priority === 'string' ? req.query.priority.trim() : '';
    if (priority && ['low', 'medium', 'high'].includes(priority)) {
      filter.priority = priority;
    }
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    if (city) {
      const safeCity = escapeRegex(city);
      filter['locationMeta.city'] = { $regex: safeCity, $options: 'i' };
    }

    const total = await Report.countDocuments(filter);
    const reports = await Report.find(filter)
      .populate("reportedBy", "fullName email")
      .sort({
        createdAt: -1,
      })
      .skip(skip)
      .limit(limit);

    res.status(200).json({
      success: true,
      data: {
        reports,
        count: total,
        pagination: buildPaginationMeta(page, limit, total),
      },
    });
  } catch (error) {
    next(error);
  }
}

// =======================================================
// DELETE REPORT
// =======================================================

export async function deleteReport(
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!isValidObjectId(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid report ID.",
      });
      return;
    }

    const report = await Report.findById(req.params.id);

    if (!report) {
      res.status(404).json({
        success: false,
        message: "Report not found.",
      });
      return;
    }

    await Comment.deleteMany({ report: report._id });
    await deleteCloudinaryAssets(report.images || []);
    await report.deleteOne();

    res.status(200).json({
      success: true,
      message: "Report deleted successfully.",
    });
  } catch (error) {
    next(error);
  }
}

export async function verifySmtpDiagnostics(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await verifyEmailTransport();
    res.status(result.verified ? 200 : 503).json({
      success: result.verified,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

