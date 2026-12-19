import { Router } from 'express';
import * as CommunityController from '../controllers/community.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

// Health
router.get('/health', CommunityController.communityHealth);

// Public / optional auth routes
router.get('/explore', CommunityController.getExploreFeed);

// Protected routes
router.use(requireAuth);

// Posts & Feed
router.post('/posts', CommunityController.createPost);
router.get('/feed', CommunityController.getFeed);
router.get('/posts/:postId', CommunityController.getPost);
router.delete('/posts/:postId', CommunityController.deletePost);

// Interactions
router.post('/like', CommunityController.toggleLike);
router.post('/comments', CommunityController.addComment);
router.get('/posts/:postId/comments', CommunityController.getComments);
router.post('/follow', CommunityController.toggleFollow);

// Profile
router.get('/users/:userId/profile', CommunityController.getUserProfile);
router.get('/users/:userId/posts', CommunityController.getUserPosts);

export const communityRoutes = router;
