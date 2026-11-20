import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/client';
import { Edit, Trash2, Plus, Eye, Check, X, AlertCircle, RefreshCw, Search } from 'lucide-react';

const AdminBlogList = () => {
    const [blogs, setBlogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');

    useEffect(() => {
        fetchBlogs();
    }, []);

    const fetchBlogs = async () => {
        setLoading(true);
        setError('');
        try {
            const { data } = await client.get('/blogs/admin');
            setBlogs(data || []);
            setLoading(false);
        } catch (err) {
            console.error('Failed to fetch admin blogs:', err);
            setError(err.response?.data?.message || err.message || 'Failed to load blog posts. Please check authorization or network.');
            setLoading(false);
        }
    };

    const deleteBlog = async (id) => {
        if (window.confirm('Are you sure you want to delete this blog post?')) {
            try {
                await client.delete(`/blogs/id/${id}`);
                setBlogs(prev => prev.filter(blog => blog._id !== id));
            } catch (err) {
                console.error(err);
                alert('Failed to delete blog post');
            }
        }
    };

    const handleApproval = async (id, approvalStatus) => {
        try {
            await client.put(`/blogs/id/${id}/approval`, { approvalStatus });
            setBlogs(prev => prev.map(blog => {
                if (blog._id === id) {
                    return {
                        ...blog,
                        approvalStatus,
                        published: approvalStatus === 'approved'
                    };
                }
                return blog;
            }));
            alert(`Blog post ${approvalStatus} successfully!`);
        } catch (err) {
            console.error(err);
            alert(`Failed to update approval status`);
        }
    };

    const filteredBlogs = blogs.filter(blog => {
        const matchesSearch = !searchQuery || 
            blog.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            blog.slug?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            blog.author?.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
            blog.category?.toLowerCase().includes(searchQuery.toLowerCase());

        if (!matchesSearch) return false;

        if (statusFilter === 'pending') return blog.approvalStatus === 'pending';
        if (statusFilter === 'approved') return blog.approvalStatus === 'approved';
        if (statusFilter === 'rejected') return blog.approvalStatus === 'rejected';
        if (statusFilter === 'published') return blog.published === true;
        if (statusFilter === 'draft') return blog.published === false;

        return true;
    });

    const pendingCount = blogs.filter(b => b.approvalStatus === 'pending').length;

    return (
        <div className="w-full min-h-screen bg-gray-50 p-6 md:p-10">
            <div className="max-w-6xl mx-auto">
                <div className="mb-6 flex items-center justify-between">
                    <Link to="/admin/dashboard" className="text-gray-600 hover:text-gray-900 font-medium flex items-center gap-2">
                        &larr; Back to Dashboard
                    </Link>
                    {pendingCount > 0 && (
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
                            {pendingCount} Pending Approval{pendingCount > 1 ? 's' : ''}
                        </span>
                    )}
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
                    <div>
                        <h1 className="text-3xl font-bold text-gray-900 font-heading">Manage Blog Posts</h1>
                        <p className="text-gray-500 text-sm mt-1">Review, approve, edit, and organize articles published on Siraba Organic</p>
                    </div>
                    <div className="flex gap-3">
                        <button
                            onClick={fetchBlogs}
                            className="bg-white border border-gray-300 text-gray-700 px-3 py-2 rounded-sm flex items-center gap-2 hover:bg-gray-50 transition text-sm font-medium"
                            title="Refresh"
                        >
                            <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
                        </button>
                        <Link to="/admin/blogs/new" className="bg-primary text-white px-4 py-2 rounded-sm flex items-center gap-2 hover:bg-primary/90 transition text-sm font-bold shadow-sm">
                            <Plus size={18} /> Create New Post
                        </Link>
                    </div>
                </div>

                {error && (
                    <div className="mb-6 bg-red-50 border border-red-200 text-red-700 p-4 rounded-sm flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <AlertCircle size={20} className="text-red-500 shrink-0" />
                            <span className="text-sm">{error}</span>
                        </div>
                        <button
                            onClick={fetchBlogs}
                            className="bg-red-600 text-white px-3 py-1 rounded-sm text-xs font-bold hover:bg-red-700"
                        >
                            Retry
                        </button>
                    </div>
                )}

                {/* Filters */}
                <div className="bg-white p-4 rounded-sm shadow-sm border border-gray-200 mb-6 flex flex-col md:flex-row gap-4 items-center justify-between">
                    <div className="relative w-full md:w-80">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            placeholder="Search by title, author, slug..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-sm focus:outline-none focus:border-primary"
                        />
                    </div>
                    <div className="flex gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
                        {[
                            { id: 'all', label: `All (${blogs.length})` },
                            { id: 'pending', label: `Pending (${pendingCount})` },
                            { id: 'approved', label: 'Approved' },
                            { id: 'rejected', label: 'Rejected' },
                            { id: 'published', label: 'Published' },
                            { id: 'draft', label: 'Draft' },
                        ].map(f => (
                            <button
                                key={f.id}
                                onClick={() => setStatusFilter(f.id)}
                                className={`px-3 py-1.5 rounded-sm text-xs font-semibold whitespace-nowrap transition-colors ${
                                    statusFilter === f.id
                                        ? 'bg-primary text-white'
                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                }`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                </div>

                {loading ? (
                    <div className="bg-white rounded-sm shadow-sm border border-gray-200 p-12 text-center text-gray-500">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-primary" />
                        Loading blog posts...
                    </div>
                ) : (
                    <div className="bg-white rounded-sm shadow-sm border border-gray-200 overflow-hidden">
                        <table className="w-full text-left">
                            <thead className="bg-gray-50 border-b border-gray-200">
                                <tr>
                                    <th className="px-6 py-4 font-semibold text-gray-700 text-xs uppercase tracking-wider">Post Details</th>
                                    <th className="px-6 py-4 font-semibold text-gray-700 text-xs uppercase tracking-wider">Author & Category</th>
                                    <th className="px-6 py-4 font-semibold text-gray-700 text-xs uppercase tracking-wider">Approval Status</th>
                                    <th className="px-6 py-4 font-semibold text-gray-700 text-xs uppercase tracking-wider">Visibility</th>
                                    <th className="px-6 py-4 font-semibold text-gray-700 text-xs uppercase tracking-wider">Date</th>
                                    <th className="px-6 py-4 font-semibold text-gray-700 text-xs uppercase tracking-wider text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {filteredBlogs.map(blog => (
                                    <tr key={blog._id} className="hover:bg-gray-50/80 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="font-semibold text-gray-900 max-w-sm line-clamp-2">{blog.title}</div>
                                            <div className="text-xs text-gray-500 truncate max-w-xs mt-0.5">{blog.slug}</div>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-600">
                                            <div className="font-medium text-gray-800">{blog.author?.name || 'Siraba Author'}</div>
                                            <span className="inline-block mt-0.5 px-2 py-0.5 text-[11px] rounded bg-gray-100 text-gray-700 font-medium">
                                                {blog.category || 'General'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`inline-flex items-center px-2.5 py-1 text-xs font-semibold rounded-full ${
                                                blog.approvalStatus === 'approved'
                                                    ? 'bg-green-100 text-green-800 border border-green-200'
                                                    : blog.approvalStatus === 'pending'
                                                    ? 'bg-amber-100 text-amber-800 border border-amber-300 animate-pulse'
                                                    : 'bg-red-100 text-red-800 border border-red-200'
                                            }`}>
                                                {blog.approvalStatus === 'approved' && 'Approved'}
                                                {blog.approvalStatus === 'pending' && 'Pending Review'}
                                                {blog.approvalStatus === 'rejected' && 'Rejected'}
                                                {!blog.approvalStatus && 'Approved'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${
                                                blog.published
                                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                    : 'bg-gray-100 text-gray-600 border border-gray-200'
                                            }`}>
                                                {blog.published ? 'Live / Published' : 'Draft / Unpublished'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-xs text-gray-500 whitespace-nowrap">
                                            {new Date(blog.createdAt).toLocaleDateString(undefined, {
                                                year: 'numeric',
                                                month: 'short',
                                                day: 'numeric'
                                            })}
                                        </td>
                                        <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                                            {blog.approvalStatus === 'pending' && (
                                                <>
                                                    <button
                                                        onClick={() => handleApproval(blog._id, 'approved')}
                                                        className="p-1.5 text-emerald-600 hover:text-white hover:bg-emerald-600 border border-emerald-300 rounded transition inline-block"
                                                        title="Approve & Publish"
                                                    >
                                                        <Check size={16} />
                                                    </button>
                                                    <button
                                                        onClick={() => handleApproval(blog._id, 'rejected')}
                                                        className="p-1.5 text-red-600 hover:text-white hover:bg-red-600 border border-red-300 rounded transition inline-block"
                                                        title="Reject"
                                                    >
                                                        <X size={16} />
                                                    </button>
                                                </>
                                            )}
                                            <Link
                                                to={`/admin/blogs/edit/${blog._id}`}
                                                className="p-1.5 text-blue-600 hover:text-blue-900 border border-blue-200 rounded hover:bg-blue-50 transition inline-block"
                                                title="Edit"
                                            >
                                                <Edit size={16} />
                                            </Link>
                                            <button
                                                onClick={() => deleteBlog(blog._id)}
                                                className="p-1.5 text-red-600 hover:text-red-900 border border-red-200 rounded hover:bg-red-50 transition inline-block"
                                                title="Delete"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                            <Link
                                                to={`/blog/${blog.slug}`}
                                                target="_blank"
                                                className="p-1.5 text-gray-500 hover:text-gray-900 border border-gray-200 rounded hover:bg-gray-50 transition inline-block"
                                                title="View Live"
                                            >
                                                <Eye size={16} />
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                                {filteredBlogs.length === 0 && (
                                    <tr>
                                        <td colSpan="6" className="px-6 py-12 text-center text-gray-500">
                                            <p className="font-medium text-base text-gray-700">No blog posts found</p>
                                            <p className="text-xs text-gray-400 mt-1">
                                                {searchQuery || statusFilter !== 'all'
                                                    ? 'Try clearing the search or status filter'
                                                    : 'Create your first post using the button above'}
                                            </p>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AdminBlogList;
