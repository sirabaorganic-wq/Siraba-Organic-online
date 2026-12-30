const BlogPost = require('../models/BlogPost');

// Optional non-blocking Vercel Deploy Hook trigger so newly published/updated blogs
// are automatically pre-rendered (SSG) on the frontend without manual redeploys.
const triggerFrontendRebuild = (reason) => {
    const hookUrl = process.env.VERCEL_DEPLOY_HOOK_URL;
    if (!hookUrl) return;
    fetch(hookUrl, { method: 'POST' })
        .then((r) => {
            if (!r.ok) {
                console.warn(`[Blog SSG Hook] Vercel deploy hook returned HTTP ${r.status} (${reason})`);
            } else {
                console.log(`[Blog SSG Hook] Triggered frontend rebuild (${reason})`);
            }
        })
        .catch((err) => {
            console.warn(`[Blog SSG Hook] Failed to trigger rebuild (${reason}):`, err.message);
        });
};

// @desc    Get all blog posts
// @route   GET /api/blogs
// @access  Public
const getBlogs = async (req, res) => {
    try {
        const { category, tag } = req.query;
        let query = { published: true, approvalStatus: 'approved' };

        if (category && category !== 'All') {
            query.category = category;
        }
        if (tag) {
            query.tags = { $in: [tag] };
        }

        const blogs = await BlogPost.find(query).select('-content').sort({ createdAt: -1 });
        res.json(blogs);
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

// @desc    Get all blog posts (Admin - includes drafts)
// @route   GET /api/blogs/admin
// @access  Private/Admin
const getAdminBlogs = async (req, res) => {
    try {
        const query = {};
        if (req.user && req.user.role === 'blog_creator' && !req.user.isAdmin) {
            query.authorId = req.user._id;
        }
        const blogs = await BlogPost.find(query).select('-content').sort({ createdAt: -1 });
        res.json(blogs);
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

// @desc    Get single blog post by slug
// @route   GET /api/blogs/:slug
// @access  Public
const getBlogBySlug = async (req, res) => {
    try {
        const blog = await BlogPost.findOne({
            slug: req.params.slug,
            published: true,
            approvalStatus: 'approved'
        });
        if (blog) {
            res.json(blog);
        } else {
            res.status(404).json({ message: 'Blog post not found' });
        }
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

// @desc    Get single blog post by ID (Admin)
// @route   GET /api/blogs/id/:id
// @access  Private/Admin
const getBlogById = async (req, res) => {
    try {
        const blog = await BlogPost.findById(req.params.id);
        if (blog) {
            res.json(blog);
        } else {
            res.status(404).json({ message: 'Blog post not found' });
        }
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

// @desc    Create a blog post
// @route   POST /api/blogs
// @access  Private/Admin
const createBlog = async (req, res) => {
    try {
        const { title, content, excerpt, image, category, tags, featured } = req.body;

        // Generate slug from title
        const slug = title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)+/g, '');

        const isBlogCreator = req.user && req.user.role === 'blog_creator' && !req.user.isAdmin;

        const blog = new BlogPost({
            title,
            slug,
            content,
            excerpt,
            image,
            category,
            tags,
            featured,
            published: isBlogCreator ? false : true,
            approvalStatus: isBlogCreator ? 'pending' : 'approved',
            authorId: req.user._id,
            author: {
                name: req.user.name,
                title: isBlogCreator ? 'Blog Creator' : 'Ayurvedic Specialist',
                avatar: ''
            }
        });

        const createdBlog = await blog.save();
        if (createdBlog.published && createdBlog.approvalStatus === 'approved') {
            triggerFrontendRebuild(`create:${createdBlog.slug}`);
        }
        res.status(201).json(createdBlog);
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

// @desc    Update a blog post
// @route   PUT /api/blogs/:id
// @access  Private/Admin
const updateBlog = async (req, res) => {
    try {
        const { title, content, excerpt, image, category, tags, featured, published } = req.body;

        const blog = await BlogPost.findById(req.params.id);

        if (blog) {
            blog.title = title || blog.title;
            blog.content = content || blog.content;
            blog.excerpt = excerpt || blog.excerpt;
            blog.image = image || blog.image;
            blog.category = category || blog.category;
            blog.tags = tags || blog.tags;
            blog.featured = featured !== undefined ? featured : blog.featured;

            const isBlogCreator = req.user && req.user.role === 'blog_creator' && !req.user.isAdmin;
            if (isBlogCreator) {
                blog.approvalStatus = 'pending';
                blog.published = false;
            } else {
                blog.published = published !== undefined ? published : blog.published;
            }

            // Re-generate slug if title changed (optional, usually kept same for SEO)
            if (title && title !== blog.title) {
                blog.slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
            }

            const updatedBlog = await blog.save();
            triggerFrontendRebuild(`update:${updatedBlog.slug}`);
            res.json(updatedBlog);
        } else {
            res.status(404).json({ message: 'Blog post not found' });
        }
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

// @desc    Delete a blog post
// @route   DELETE /api/blogs/:id
// @access  Private/Admin
const deleteBlog = async (req, res) => {
    try {
        const blog = await BlogPost.findById(req.params.id);

        if (blog) {
            const slug = blog.slug;
            await blog.deleteOne();
            triggerFrontendRebuild(`delete:${slug}`);
            res.json({ message: 'Blog removed' });
        } else {
            res.status(404).json({ message: 'Blog post not found' });
        }
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

const approveBlog = async (req, res) => {
    try {
        const { approvalStatus } = req.body; // 'approved' or 'rejected'
        if (!['approved', 'rejected'].includes(approvalStatus)) {
            return res.status(400).json({ message: 'Invalid approval status value' });
        }

        const blog = await BlogPost.findById(req.params.id);
        if (!blog) {
            return res.status(404).json({ message: 'Blog post not found' });
        }

        blog.approvalStatus = approvalStatus;
        blog.published = approvalStatus === 'approved';
        await blog.save();
        triggerFrontendRebuild(`approval:${approvalStatus}:${blog.slug}`);

        res.json({ message: `Blog post ${approvalStatus} successfully`, blog });
    } catch (error) {
        res.status(500).json({ message: 'Server Error', error: error.message });
    }
};

module.exports = {
    getBlogs,
    getAdminBlogs,
    getBlogBySlug,
    getBlogById,
    createBlog,
    updateBlog,
    deleteBlog,
    approveBlog
};
