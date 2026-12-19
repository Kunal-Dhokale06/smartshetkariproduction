import { prisma } from './prisma.service';

/**
 * Community service – business logic for farmer social features.
 * Uses the main Prisma client since community models live in schema.prisma.
 */
export class CommunityService {
  // ---------- Posts ----------
  async createPost(data: {
    userId: string;
    caption?: string;
    mediaUrl?: string;
    mediaType?: 'IMAGE' | 'VIDEO';
  }) {
    return prisma.communityPost.create({
      data: {
        userId: data.userId,
        caption: data.caption,
        mediaUrl: data.mediaUrl,
        mediaType: data.mediaType || 'IMAGE',
      },
      include: {
        user: {
          select: { id: true, name: true, avatarUrl: true, village: true, district: true },
        },
        _count: { select: { likes: true, comments: true } },
      },
    });
  }

  async getPost(postId: string, currentUserId: string) {
    const post = await prisma.communityPost.findUnique({
      where: { id: postId },
      include: {
        user: {
          select: { id: true, name: true, avatarUrl: true, village: true, district: true },
        },
        comments: {
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            user: {
              select: { id: true, name: true, avatarUrl: true },
            },
          },
        },
        likes: {
          where: { userId: currentUserId },
          select: { id: true },
        },
        _count: { select: { likes: true, comments: true } },
      },
    });
    if (!post) return null;
    return {
      ...post,
      isLikedByMe: post.likes.length > 0,
      likes: undefined, // strip raw likes array
    };
  }

  async getFeed(currentUserId: string, skip = 0, take = 20) {
    // Get IDs the current user follows
    const follows = await prisma.communityFollow.findMany({
      where: { followerId: currentUserId },
      select: { followingId: true },
    });
    const followingIds = follows.map((f) => f.followingId);

    const posts = await prisma.communityPost.findMany({
      where: {
        OR: [
          { userId: currentUserId },
          { userId: { in: followingIds } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: {
        user: {
          select: { id: true, name: true, avatarUrl: true, village: true, district: true },
        },
        likes: {
          where: { userId: currentUserId },
          select: { id: true },
        },
        _count: { select: { likes: true, comments: true } },
      },
    });

    return posts.map((p) => ({
      ...p,
      isLikedByMe: p.likes.length > 0,
      likes: undefined,
    }));
  }

  async getExploreFeed(skip = 0, take = 20, currentUserId?: string) {
    const posts = await prisma.communityPost.findMany({
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: {
        user: {
          select: { id: true, name: true, avatarUrl: true, village: true, district: true },
        },
        likes: currentUserId
          ? { where: { userId: currentUserId }, select: { id: true } }
          : false,
        _count: { select: { likes: true, comments: true } },
      },
    });

    return posts.map((p: any) => ({
      ...p,
      isLikedByMe: currentUserId ? (p.likes?.length > 0) : false,
      likes: undefined,
    }));
  }

  // ---------- Likes ----------
  async toggleLike(userId: string, postId: string) {
    const existing = await prisma.communityLike.findUnique({
      where: { userId_postId: { userId, postId } },
    });

    if (existing) {
      await prisma.$transaction([
        prisma.communityLike.delete({ where: { id: existing.id } }),
        prisma.communityPost.update({
          where: { id: postId },
          data: { likesCount: { decrement: 1 } },
        }),
      ]);
      return { liked: false };
    }

    await prisma.$transaction([
      prisma.communityLike.create({ data: { userId, postId } }),
      prisma.communityPost.update({
        where: { id: postId },
        data: { likesCount: { increment: 1 } },
      }),
    ]);
    return { liked: true };
  }

  // ---------- Comments ----------
  async addComment(data: { userId: string; postId: string; content: string }) {
    return prisma.communityComment.create({
      data: {
        userId: data.userId,
        postId: data.postId,
        content: data.content,
      },
      include: {
        user: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });
  }

  async getComments(postId: string, skip = 0, take = 50) {
    return prisma.communityComment.findMany({
      where: { postId },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: {
        user: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });
  }

  // ---------- Follow / Unfollow ----------
  async toggleFollow(followerId: string, followingId: string) {
    if (followerId === followingId) {
      throw new Error('Cannot follow yourself.');
    }
    const existing = await prisma.communityFollow.findUnique({
      where: { followerId_followingId: { followerId, followingId } },
    });
    if (existing) {
      await prisma.communityFollow.delete({ where: { id: existing.id } });
      return { following: false };
    }
    await prisma.communityFollow.create({ data: { followerId, followingId } });
    return { following: true };
  }

  // ---------- User Profile ----------
  async getUserProfile(userId: string, currentUserId?: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        village: true,
        taluka: true,
        district: true,
        state: true,
        createdAt: true,
        _count: {
          select: {
            communityPosts: true,
            followers: true,
            following: true,
          },
        },
      },
    });
    if (!user) return null;

    let isFollowing = false;
    if (currentUserId && currentUserId !== userId) {
      const follow = await prisma.communityFollow.findUnique({
        where: { followerId_followingId: { followerId: currentUserId, followingId: userId } },
      });
      isFollowing = !!follow;
    }

    return { ...user, isFollowing };
  }

  async getUserPosts(userId: string, skip = 0, take = 20, currentUserId?: string) {
    const posts = await prisma.communityPost.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
      include: {
        user: {
          select: { id: true, name: true, avatarUrl: true, village: true, district: true },
        },
        likes: currentUserId
          ? { where: { userId: currentUserId }, select: { id: true } }
          : false,
        _count: { select: { likes: true, comments: true } },
      },
    });

    return posts.map((p: any) => ({
      ...p,
      isLikedByMe: currentUserId ? (p.likes?.length > 0) : false,
      likes: undefined,
    }));
  }

  // ---------- Delete Post ----------
  async deletePost(postId: string, userId: string) {
    const post = await prisma.communityPost.findUnique({ where: { id: postId } });
    if (!post || post.userId !== userId) {
      throw new Error('Post not found or you are not the owner.');
    }
    await prisma.communityPost.delete({ where: { id: postId } });
    return { deleted: true };
  }
}

export const communityService = new CommunityService();
