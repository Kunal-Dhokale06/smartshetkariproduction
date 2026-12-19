import { Response, NextFunction } from 'express';
import { communityService } from '../services/community.service';
import { AppResponse } from '../utils/apiResponse';
import { AuthRequest } from '../types/auth.types';
import { logger } from '../utils/logger';

/**
 * Community Controller – handles all community API endpoints.
 * Uses the existing requireAuth middleware for authentication.
 */

// ---------- Health ----------
export async function communityHealth(req: AuthRequest, res: Response) {
  return AppResponse.success(req, res, { message: 'Community API is healthy 🌾' });
}

// ---------- Posts ----------
export async function createPost(req: AuthRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const { caption, mediaUrl, mediaType } = req.body;

    if (!caption && !mediaUrl) {
      return AppResponse.error(req, res, 'Either caption or media is required.', 400);
    }

    const post = await communityService.createPost({
      userId,
      caption,
      mediaUrl,
      mediaType,
    });

    return AppResponse.created(req, res, post, 'Post created successfully');
  } catch (error: any) {
    logger.error('Error creating post:', error?.message);
    return AppResponse.error(req, res, 'Failed to create post.', 500, error?.message);
  }
}

export async function getFeed(req: AuthRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const skip = Number(req.query.skip) || 0;
    const take = Math.min(Number(req.query.take) || 20, 50);

    const feed = await communityService.getFeed(userId, skip, take);
    return AppResponse.success(req, res, feed);
  } catch (error: any) {
    logger.error('Error fetching feed:', error?.message);
    return AppResponse.error(req, res, 'Failed to fetch feed.', 500, error?.message);
  }
}

export async function getExploreFeed(req: AuthRequest, res: Response) {
  try {
    const skip = Number(req.query.skip) || 0;
    const take = Math.min(Number(req.query.take) || 20, 50);
    const userId = req.user?.id;

    const feed = await communityService.getExploreFeed(skip, take, userId);
    return AppResponse.success(req, res, feed);
  } catch (error: any) {
    logger.error('Error fetching explore feed:', error?.message);
    return AppResponse.error(req, res, 'Failed to fetch explore feed.', 500, error?.message);
  }
}

export async function getPost(req: AuthRequest, res: Response) {
  try {
    const postId = String(req.params.postId || '');
    const userId = req.user!.id;

    const post = await communityService.getPost(postId, userId);
    if (!post) {
      return AppResponse.error(req, res, 'Post not found.', 404);
    }
    return AppResponse.success(req, res, post);
  } catch (error: any) {
    logger.error('Error fetching post:', error?.message);
    return AppResponse.error(req, res, 'Failed to fetch post.', 500, error?.message);
  }
}

export async function deletePost(req: AuthRequest, res: Response) {
  try {
    const postId = String(req.params.postId || '');
    const userId = req.user!.id;

    await communityService.deletePost(postId, userId);
    return AppResponse.success(req, res, { message: 'Post deleted.' });
  } catch (error: any) {
    logger.error('Error deleting post:', error?.message);
    return AppResponse.error(req, res, error?.message || 'Failed to delete post.', 400);
  }
}

// ---------- Likes ----------
export async function toggleLike(req: AuthRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const { postId } = req.body;

    if (!postId) {
      return AppResponse.error(req, res, 'postId is required.', 400);
    }

    const result = await communityService.toggleLike(userId, postId);
    return AppResponse.success(req, res, result);
  } catch (error: any) {
    logger.error('Error toggling like:', error?.message);
    return AppResponse.error(req, res, 'Failed to toggle like.', 500, error?.message);
  }
}

// ---------- Comments ----------
export async function addComment(req: AuthRequest, res: Response) {
  try {
    const userId = req.user!.id;
    const { postId, content } = req.body;

    if (!postId || !content?.trim()) {
      return AppResponse.error(req, res, 'postId and content are required.', 400);
    }

    const comment = await communityService.addComment({ userId, postId, content: content.trim() });
    return AppResponse.created(req, res, comment, 'Comment added successfully');
  } catch (error: any) {
    logger.error('Error adding comment:', error?.message);
    return AppResponse.error(req, res, 'Failed to add comment.', 500, error?.message);
  }
}

export async function getComments(req: AuthRequest, res: Response) {
  try {
    const postId = String(req.params.postId || '');
    const skip = Number(req.query.skip) || 0;
    const take = Math.min(Number(req.query.take) || 50, 100);

    const comments = await communityService.getComments(postId, skip, take);
    return AppResponse.success(req, res, comments);
  } catch (error: any) {
    logger.error('Error fetching comments:', error?.message);
    return AppResponse.error(req, res, 'Failed to fetch comments.', 500, error?.message);
  }
}

// ---------- Follow ----------
export async function toggleFollow(req: AuthRequest, res: Response) {
  try {
    const followerId = req.user!.id;
    const { userId: followingId } = req.body;

    if (!followingId) {
      return AppResponse.error(req, res, 'userId is required.', 400);
    }

    const result = await communityService.toggleFollow(followerId, followingId);
    return AppResponse.success(req, res, result);
  } catch (error: any) {
    logger.error('Error toggling follow:', error?.message);
    return AppResponse.error(req, res, error?.message || 'Failed to toggle follow.', 400);
  }
}

// ---------- Profile ----------
export async function getUserProfile(req: AuthRequest, res: Response) {
  try {
    const userId = String(req.params.userId || '');
    const currentUserId = req.user?.id;

    const profile = await communityService.getUserProfile(userId, currentUserId);
    if (!profile) {
      return AppResponse.error(req, res, 'User not found.', 404);
    }
    return AppResponse.success(req, res, profile);
  } catch (error: any) {
    logger.error('Error fetching user profile:', error?.message);
    return AppResponse.error(req, res, 'Failed to fetch user profile.', 500, error?.message);
  }
}

export async function getUserPosts(req: AuthRequest, res: Response) {
  try {
    const userId = String(req.params.userId || '');
    const currentUserId = req.user?.id;
    const skip = Number(req.query.skip) || 0;
    const take = Math.min(Number(req.query.take) || 20, 50);

    const posts = await communityService.getUserPosts(userId, skip, take, currentUserId);
    return AppResponse.success(req, res, posts);
  } catch (error: any) {
    logger.error('Error fetching user posts:', error?.message);
    return AppResponse.error(req, res, 'Failed to fetch user posts.', 500, error?.message);
  }
}
