import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getUsers, getTeams, updateUser, ErrorResponse } from '@/lib/api'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/contexts/AuthContext'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Loader2, MoreHorizontal, UserRoundPen, X } from 'lucide-react'
import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Input } from '@/components/ui/input'
import { toast } from '@/hooks/use-toast'

const registerSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  teamIds: z.array(z.string()),
})

type RegisterFormValues = z.infer<typeof registerSchema>

export default function UsersPage() {
  const { data: users, isLoading: loadingUsers } = useQuery({
    queryKey: ['users'],
    queryFn: getUsers,
  })

  const { data: teams } = useQuery({
    queryKey: ['teams'],
    queryFn: getTeams,
  })

  const queryClient = useQueryClient()

  const teamMap = new Map(teams?.map((t) => [t.id, t.name]) ?? [])
  const isLoading = loadingUsers

  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'

  const [editingUser, setEditingUser] = useState(null)

  const handleEdit = (user) => {
    console.log('Editing user:', user)
    setEditingUser(user)
  }

  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    values: {
      firstName: editingUser?.firstName ?? '',
      lastName: editingUser?.lastName ?? '',
      teamIds: editingUser?.teamIds ?? [],
    },
  })

  const updateUserMutation = useMutation({
    mutationFn: (params: {
      userId: string
      data: Partial<RegisterFormValues>
    }) => updateUser(params.userId, params.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team-members'] })
      queryClient.invalidateQueries({ queryKey: ['users'] })
      toast({ title: 'User updated successfully' })
    },
    onError: (err: ErrorResponse) => {
      toast({
        variant: 'destructive',
        title: 'Failed to update user',
        description: err.message || 'Please try again.',
      })
    },
  })

  const onSubmit = async (values: RegisterFormValues) => {
    updateUserMutation.mutate({
      userId: editingUser.id,
      data: values,
    })
    setEditingUser(null)
  }

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-2xl font-bold">Users</h1>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Teams</TableHead>
              <TableHead>Role</TableHead>
              {isAdmin && <TableHead>Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {users?.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  {u.firstName} {u.lastName}
                </TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell>
                  {u.teamIds && u.teamIds.length > 0 ? (
                    <span>
                      {u.teamIds.map((id) => teamMap.get(id)).join(', ')}
                    </span>
                  ) : (
                    <span className="text-muted-foreground italic">None</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="capitalize">
                    {u.role}
                  </Badge>
                </TableCell>
                {isAdmin && (
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEdit(u)}>
                          Edit
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editingUser} onOpenChange={() => setEditingUser(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>Update the user details.</DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>First Name</FormLabel>
                      <FormControl>
                        <Input placeholder="John" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Last Name</FormLabel>
                      <FormControl>
                        <Input placeholder="Doe" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="teamIds"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Teams</FormLabel>
                      <div className="flex flex-wrap gap-2">
                        {field.value.length > 0 ? (
                          field.value.map((id) => (
                            <Badge
                              key={id}
                              variant="secondary"
                              className="flex items-center gap-1 pr-1"
                            >
                              {teamMap.get(id)}
                              <button
                                type="button"
                                onClick={() =>
                                  field.onChange(
                                    field.value.filter((tid) => tid !== id),
                                  )
                                }
                                className="ml-1 rounded-full hover:bg-muted-foreground/20"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </Badge>
                          ))
                        ) : (
                          <span className="text-muted-foreground italic text-sm">
                            No teams
                          </span>
                        )}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <UserRoundPen />
                )}
                Update User
              </Button>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
