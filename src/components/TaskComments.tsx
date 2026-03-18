import { useState, useEffect, useCallback, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { format } from 'date-fns'
import { Loader2, Reply, Pencil, Trash2, MessageSquare } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Separator } from '@/components/ui/separator'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useToast } from '@/hooks/use-toast'
import {
  getTaskComments,
  createTaskComment,
  updateTaskComment,
  deleteTaskComment,
  type CommentDto,
  type ErrorResponse,
} from '@/lib/api'

const MAX_CHARS = 3000

/**
 * Ensures a UTC date string from the server is parsed correctly.
 * The backend may omit the 'Z' suffix, which causes JS to treat the
 * timestamp as local time instead of UTC.
 */
function parseUtcDate(dateStr: string): Date {
  if (!dateStr.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(dateStr)) {
    return new Date(dateStr + 'Z')
  }
  return new Date(dateStr)
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function CharCounter({ value, max }: { value: number; max: number }) {
  const remaining = max - value
  const className =
    remaining <= 100
      ? 'text-red-500'
      : remaining <= 300
        ? 'text-amber-500'
        : 'text-muted-foreground'
  return (
    <span className={`text-xs tabular-nums ${className}`}>
      {value}/{max}
    </span>
  )
}

// ---------------------------------------------------------------------------
// CommentComposer — reusable text entry with char counter & action buttons
// ---------------------------------------------------------------------------
function CommentComposer({
  placeholder = 'Write a comment...',
  submitLabel = 'Add Comment',
  value,
  onChange,
  onSubmit,
  onCancel,
  submitting,
  autoFocus,
}: {
  placeholder?: string
  submitLabel?: string
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  onCancel: () => void
  submitting: boolean
  autoFocus?: boolean
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus()
    }
  }, [autoFocus])

  return (
    <div className="space-y-2">
      <Textarea
        ref={textareaRef}
        placeholder={placeholder}
        maxLength={MAX_CHARS}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-[80px] resize-y text-sm"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && value.trim()) {
            e.preventDefault()
            onSubmit()
          }
        }}
      />
      <div className="flex items-center justify-between">
        <CharCounter value={value.length} max={MAX_CHARS} />
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange('')
              onCancel()
            }}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={onSubmit}
            disabled={submitting || !value.trim()}
          >
            {submitting && (
              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
            )}
            {submitLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// CommentItem — renders a single comment (and optionally its reply composer)
// ---------------------------------------------------------------------------
function CommentItem({
  comment,
  currentUserId,
  isAdmin,
  taskId,
  isReply,
  replyingToId,
  hasReplies = false,
  onReplyClick,
  onReplyCancelOrSubmit,
  onDeleted,
  onUpdated,
}: {
  comment: CommentDto
  currentUserId: string
  isAdmin: boolean
  taskId: string
  isReply: boolean
  replyingToId: string | null
  hasReplies?: boolean
  onReplyClick: (commentId: string) => void
  onReplyCancelOrSubmit: () => void
  onDeleted: (commentId: string) => void
  onUpdated: (updated: CommentDto) => void
}) {
  const { toast } = useToast()
  const [editing, setEditing] = useState(false)
  const [editContent, setEditContent] = useState(comment.content)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [replyContent, setReplyContent] = useState('')
  const [submittingReply, setSubmittingReply] = useState(false)

  const isAuthor = comment.authorId === currentUserId
  const showingReplyBox = replyingToId === comment.id

  const handleSaveEdit = async () => {
    if (!editContent.trim()) return
    setSaving(true)
    try {
      const updated = await updateTaskComment(taskId, comment.id, {
        content: editContent.trim(),
      })
      onUpdated(updated)
      setEditing(false)
      toast({ title: 'Comment updated' })
    } catch (err) {
      const apiErr = err as ErrorResponse
      toast({
        variant: 'destructive',
        title: 'Failed to update comment',
        description: apiErr.message || 'Please try again.',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await deleteTaskComment(taskId, comment.id)
      onDeleted(comment.id)
      toast({ title: 'Comment deleted' })
    } catch (err) {
      const apiErr = err as ErrorResponse
      toast({
        variant: 'destructive',
        title: 'Failed to delete comment',
        description: apiErr.message || 'Please try again.',
      })
    } finally {
      setDeleting(false)
    }
  }

  const handleSubmitReply = async () => {
    if (!replyContent.trim()) return
    setSubmittingReply(true)
    // The actual reply submission is handled by the parent via the onReplyCancelOrSubmit
    // callback pattern — we just call back up with data via a different approach.
    // Here we do it directly and tell the parent to refresh.
    try {
      await createTaskComment(taskId, {
        content: replyContent.trim(),
        parentCommentId: comment.id,
      })
      setReplyContent('')
      onReplyCancelOrSubmit()
    } catch (err) {
      const apiErr = err as ErrorResponse
      toast({
        variant: 'destructive',
        title: 'Failed to add reply',
        description: apiErr.message || 'Please try again.',
      })
    } finally {
      setSubmittingReply(false)
    }
  }

  return (
    <div className="group">
      <div className="flex gap-3">
        {/* Avatar */}
        <Avatar className="h-7 w-7 flex-shrink-0 mt-0.5">
          <AvatarFallback className="text-[10px] bg-primary/10 text-primary">
            {getInitials(comment.authorName)}
          </AvatarFallback>
        </Avatar>

        <div className="flex-1 min-w-0">
          {/* Header row */}
          <div className="flex items-baseline gap-2 mb-1">
            <span className="text-sm font-semibold leading-none">
              {comment.authorName}
            </span>
            <span className="text-xs text-muted-foreground">
              {format(parseUtcDate(comment.createdAtUtc), 'MM/dd/yy, h:mm a')}
            </span>
            {comment.updatedAtUtc && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="text-xs text-muted-foreground italic cursor-default">
                      (edited)
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    Last edited on{' '}
                    {format(
                      parseUtcDate(comment.updatedAtUtc),
                      'MM/dd/yy, h:mm a',
                    )}
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>

          {/* Content or edit form */}
          {editing ? (
            <CommentComposer
              placeholder="Edit your comment…"
              submitLabel="Save"
              value={editContent}
              onChange={setEditContent}
              onSubmit={handleSaveEdit}
              onCancel={() => {
                setEditing(false)
                setEditContent(comment.content)
              }}
              submitting={saving}
              autoFocus
            />
          ) : (
            <div className="prose prose-sm max-w-none dark:prose-invert text-foreground [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {comment.content}
              </ReactMarkdown>
            </div>
          )}

          {/* Action buttons (hide when editing) */}
          {!editing && (
            <div className="flex items-center gap-1 mt-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
              {!isReply && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs text-muted-foreground"
                  onClick={() => onReplyClick(comment.id)}
                >
                  <Reply className="h-3 w-3 mr-1" />
                  Reply
                </Button>
              )}
              {isAuthor && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs text-muted-foreground"
                  onClick={() => {
                    setEditContent(comment.content)
                    setEditing(true)
                  }}
                >
                  <Pencil className="h-3 w-3 mr-1" />
                  Edit
                </Button>
              )}
              {(isAuthor || isAdmin) && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
                      disabled={deleting}
                    >
                      {deleting ? (
                        <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3 mr-1" />
                      )}
                      Delete
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete Comment</AlertDialogTitle>
                      <AlertDialogDescription>
                        {hasReplies
                          ? 'This comment has replies. Deleting it will remove the entire thread. This cannot be undone.'
                          : 'Are you sure you want to delete this comment? This cannot be undone.'}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={handleDelete}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Inline reply composer */}
      {showingReplyBox && !isReply && (
        <div className="mt-3 ml-10">
          <CommentComposer
            placeholder="Write a reply..."
            submitLabel="Reply"
            value={replyContent}
            onChange={setReplyContent}
            onSubmit={handleSubmitReply}
            onCancel={() => {
              setReplyContent('')
              onReplyCancelOrSubmit()
            }}
            submitting={submittingReply}
            autoFocus
          />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// TaskComments — main exported component
// ---------------------------------------------------------------------------
interface TaskCommentsProps {
  taskId: string
  currentUserId: string
  isAdmin: boolean
  onCountChanged?: (count: number) => void
}

export function TaskComments({
  taskId,
  currentUserId,
  isAdmin,
  onCountChanged,
}: TaskCommentsProps) {
  const { toast } = useToast()
  const [comments, setComments] = useState<CommentDto[]>([])
  const [loading, setLoading] = useState(true)
  const [newContent, setNewContent] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [replyingToId, setReplyingToId] = useState<string | null>(null)

  // Keep a stable ref to onCountChanged so it never appears in fetchComments deps
  const onCountChangedRef = useRef(onCountChanged)
  useEffect(() => {
    onCountChangedRef.current = onCountChanged
  })

  // Load comments
  const fetchComments = useCallback(async () => {
    setLoading(true)
    try {
      const data = await getTaskComments(taskId)
      setComments(data)
      onCountChangedRef.current?.(data.length)
    } catch (err) {
      const apiErr = err as ErrorResponse
      toast({
        variant: 'destructive',
        title: 'Failed to load comments',
        description: apiErr.message || 'Please try again.',
      })
    } finally {
      setLoading(false)
    }
  }, [taskId, toast])

  useEffect(() => {
    fetchComments()
  }, [fetchComments])

  const handleAddComment = async () => {
    if (!newContent.trim()) return
    setSubmitting(true)

    // Optimistic comment (temporary id)
    const optimisticId = `__optimistic__${Date.now()}`
    const optimistic: CommentDto = {
      id: optimisticId,
      taskId,
      parentCommentId: null,
      authorId: currentUserId,
      authorName: 'You',
      content: newContent.trim(),
      createdAtUtc: new Date().toISOString(),
      updatedAtUtc: null,
    }
    setComments((prev) => {
      onCountChangedRef.current?.(prev.length + 1)
      return [...prev, optimistic]
    })
    const contentToSubmit = newContent.trim()
    setNewContent('')

    try {
      const created = await createTaskComment(taskId, {
        content: contentToSubmit,
      })
      // Replace optimistic with real (count unchanged)
      setComments((prev) =>
        prev.map((c) => (c.id === optimisticId ? created : c)),
      )
    } catch (err) {
      // Revert
      setComments((prev) => {
        const reverted = prev.filter((c) => c.id !== optimisticId)
        onCountChangedRef.current?.(reverted.length)
        return reverted
      })
      setNewContent(contentToSubmit)
      const apiErr = err as ErrorResponse
      toast({
        variant: 'destructive',
        title: 'Failed to add comment',
        description: apiErr.message || 'Please try again.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleCommentUpdated = (updated: CommentDto) => {
    setComments((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
  }

  const handleCommentDeleted = (commentId: string) => {
    // Remove the comment and any replies to it
    setComments((prev) => {
      const next = prev.filter(
        (c) => c.id !== commentId && c.parentCommentId !== commentId,
      )
      onCountChangedRef.current?.(next.length)
      return next
    })
  }

  const handleReplySubmitted = () => {
    // Refresh after a reply is successfully posted
    setReplyingToId(null)
    fetchComments()
  }

  const topLevelComments = comments.filter((c) => c.parentCommentId === null)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold">
          Comments{' '}
          {comments.length > 0 && (
            <span className="text-muted-foreground font-normal">
              ({comments.length})
            </span>
          )}
        </h3>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : topLevelComments.length === 0 ? (
        <p className="text-sm text-muted-foreground italic py-2">
          No comments yet. Be the first to comment!
        </p>
      ) : (
        <div className="space-y-4">
          {topLevelComments.map((comment) => {
            const replies = comments.filter(
              (c) => c.parentCommentId === comment.id,
            )
            return (
              <div key={comment.id} className="space-y-3">
                <CommentItem
                  comment={comment}
                  currentUserId={currentUserId}
                  isAdmin={isAdmin}
                  taskId={taskId}
                  isReply={false}
                  replyingToId={replyingToId}
                  hasReplies={replies.length > 0}
                  onReplyClick={(id) =>
                    setReplyingToId((prev) => (prev === id ? null : id))
                  }
                  onReplyCancelOrSubmit={handleReplySubmitted}
                  onDeleted={handleCommentDeleted}
                  onUpdated={handleCommentUpdated}
                />
                {replies.length > 0 && (
                  <div className="ml-10 space-y-3 border-l-2 border-muted pl-3">
                    {replies.map((reply) => (
                      <CommentItem
                        key={reply.id}
                        comment={reply}
                        currentUserId={currentUserId}
                        isAdmin={isAdmin}
                        taskId={taskId}
                        isReply={true}
                        replyingToId={null}
                        onReplyClick={() => {}}
                        onReplyCancelOrSubmit={() => {}}
                        onDeleted={handleCommentDeleted}
                        onUpdated={handleCommentUpdated}
                      />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Top-level composer */}
      <Separator />
      <CommentComposer
        value={newContent}
        onChange={setNewContent}
        onSubmit={handleAddComment}
        onCancel={() => setNewContent('')}
        submitting={submitting}
      />
    </div>
  )
}
