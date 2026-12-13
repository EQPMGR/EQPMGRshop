

'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/components/ui/sheet';
import type { WorkOrder, WorkOrderStatus } from '@/lib/types';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import { BikeFitDialog } from './bike-fit-dialog';
import { db } from '@/lib/supabase';
import type { Equipment } from '@/lib/types';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { printWorkOrder } from '@/lib/print-work-order';
import { UpdateStatusDialog } from './update-status-dialog';
import { getAccessToken } from '@/lib/client-auth';
import { addWorkOrderNoteAction, getWorkOrderNotesAction, type WorkOrderNote } from '@/app/dashboard/work-orders/actions';

interface WorkOrderDetailSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  workOrder: WorkOrder | null;
  onStatusUpdated: (workOrderId: string, status: WorkOrderStatus) => void;
}

function fitDataFromRow(value: unknown): any {
  if (Array.isArray(value)) return value.map(fitDataFromRow);
  if (!value || typeof value !== 'object') return value ?? undefined;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), fitDataFromRow(v)]));
}

export function WorkOrderDetailSheet({
  isOpen,
  onOpenChange,
  workOrder,
  onStatusUpdated,
}: WorkOrderDetailSheetProps) {
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [loadingEquipment, setLoadingEquipment] = useState(false);
  const [isStatusDialogOpen, setIsStatusDialogOpen] = useState(false);
  const [notes, setNotes] = useState<WorkOrderNote[]>([]);
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const { toast } = useToast();

  const fetchEquipmentData = async () => {
    if (isOpen && workOrder?.userId && workOrder?.equipmentId) {
        setLoadingEquipment(true);
        try {
          const { data, error } = await db
            .from('equipment')
            .select('*')
            .eq('id', workOrder.equipmentId)
            .eq('user_id', workOrder.userId)
            .single();

          if (error || !data) {
            // Usually the rider sold or gave the bike away (rider app: bike
            // transfer, migration 029) or deleted it. Shops only see a bike while
            // the rider who booked the job still owns it; the work order keeps
            // the bike's name, brand and model.
            toast({
              title: 'Bike no longer on file',
              description: "This customer no longer has this bike in EQPMGR (it may have been sold). The work order's details are kept.",
            });
            setEquipment(null);
          } else {
            // The row is snake_case; the fit dialog reads fitData. The rider app
            // stores fit keys snake_case, the shop camelCase: accept both.
            setEquipment({ ...data, fitData: fitDataFromRow(data.fit_data) } as Equipment);
          }
        } catch (error) {
          console.error("Error fetching equipment:", error);
          toast({
            variant: 'destructive',
            title: 'Error',
            description: 'Failed to fetch equipment data. Check security rules.',
          });
          setEquipment(null);
        } finally {
          setLoadingEquipment(false);
        }
      } else {
        setEquipment(null);
      }
  }

  useEffect(() => {
    fetchEquipmentData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, workOrder, toast]);

  const workOrderId = workOrder?.id;
  useEffect(() => {
    setNotes([]);
    setNoteText('');
    if (!isOpen || !workOrderId) return;

    let stale = false;
    (async () => {
      const result = await getWorkOrderNotesAction({ accessToken: await getAccessToken(), workOrderId });
      if (stale) return;
      if (result.success) {
        setNotes(result.notes);
      } else {
        toast({ variant: 'destructive', title: 'Error', description: result.message });
      }
    })().catch(() => {
      if (!stale) toast({ variant: 'destructive', title: 'Error', description: 'Could not load the notes.' });
    });
    return () => { stale = true; };
  }, [isOpen, workOrderId, toast]);

  const handleAddNote = async () => {
    if (!workOrderId || !noteText.trim()) return;
    setSavingNote(true);
    try {
      const result = await addWorkOrderNoteAction({ accessToken: await getAccessToken(), workOrderId, body: noteText });
      if (!result.success || !result.note) throw new Error(result.message);
      const added = result.note;
      setNotes(prev => [added, ...prev]);
      setNoteText('');
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message || 'Could not save the note.' });
    } finally {
      setSavingNote(false);
    }
  };


  if (!workOrder) {
    return null;
  }

  const statusVariant: { [key in WorkOrderStatus]: "default" | "secondary" | "destructive" | "outline" } = {
    "New": "default",
    "Customer Contacted": "secondary",
    "Appointment Booked": "secondary",
    "Bike in Shop": "secondary",
    "Awaiting Parts": "destructive",
    "Awaiting Service": "secondary",
    "In Service": "secondary",
    "Testing": "secondary",
    "Bike Ready": "outline",
    "Completed": "outline",
    "Cancelled": "outline",
  };

  const handleFitDataSuccess = () => {
     fetchEquipmentData();
  }

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-headline text-primary">Work Order Details</SheetTitle>
          <SheetDescription>
            Review the details for work order #{workOrder.id.substring(0, 7)}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-6 py-6">
          {/* Customer Information */}
          <div className="space-y-2">
             <h3 className="font-semibold text-foreground">Customer Information</h3>
             <div className="rounded-md border p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                    <span className="text-muted-foreground">Name</span>
                    <span className="font-medium text-foreground">{workOrder.customerName}</span>
                </div>
                 <div className="flex justify-between">
                    <span className="text-muted-foreground">Email</span>
                    <span className="font-medium text-foreground">{workOrder.userEmail}</span>
                </div>
                 <div className="flex justify-between">
                    <span className="text-muted-foreground">Phone</span>
                    <span className="font-medium text-foreground">{workOrder.userPhone}</span>
                </div>
             </div>
          </div>

          {/* Equipment Information */}
           <div className="space-y-2">
             <h3 className="font-semibold text-foreground">Equipment Details</h3>
             <div className="rounded-md border p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                    <span className="text-muted-foreground">Bike</span>
                    <span className="font-medium text-foreground">{workOrder.bike}</span>
                </div>
                 <div className="flex justify-between">
                    <span className="text-muted-foreground">Nickname</span>
                    <span className="font-medium text-foreground">{workOrder.equipmentName}</span>
                </div>
                <div className="pt-2 flex flex-col gap-2">
                    {loadingEquipment ? (
                        <Button disabled className="w-full">
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Loading Fit Data...
                        </Button>
                    ) : equipment ? (
                       <>
                         <BikeFitDialog 
                            equipment={equipment} 
                            userId={workOrder.userId}
                            onSuccess={handleFitDataSuccess}
                        >
                            <Button className="w-full bg-accent hover:bg-accent/90">Edit Bike Fit</Button>
                         </BikeFitDialog>
                         <Button variant="secondary" asChild>
                            <Link href={`/dashboard/equipment/${equipment.id}?userId=${workOrder.userId}`}>
                                View Full Equipment Record
                            </Link>
                         </Button>
                       </>
                    ) : (
                         <Button disabled variant="outline" className="w-full">No Equipment Found</Button>
                    )}
                </div>
             </div>
          </div>
          
           {/* Service Information */}
           <div className="space-y-2">
             <h3 className="font-semibold text-foreground">Service Details</h3>
             <div className="rounded-md border p-4 space-y-4 text-sm">
                <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">Date Received</span>
                    <span className="font-medium text-foreground">{workOrder.createdAt}</span>
                </div>
                 <div className="flex justify-between items-center">
                    <span className="text-muted-foreground">Status</span>
                    <Badge variant={statusVariant[workOrder.status]}>{workOrder.status}</Badge>
                </div>
                 <div className="space-y-1">
                    <span className="text-muted-foreground">Issue Reported</span>
                    <p className="font-medium text-foreground">{workOrder.issueDescription}</p>
                </div>
                 <div className="space-y-1">
                    <span className="text-muted-foreground">Customer Notes</span>
                    <p className="font-medium text-foreground italic">
                        {workOrder.notes || "No notes provided."}
                    </p>
                </div>
             </div>
          </div>

           {/* Internal Notes */}
           <div className="space-y-2">
             <h3 className="font-semibold text-foreground">Internal Shop Notes</h3>
              <div className="grid w-full gap-1.5">
                <Label htmlFor="message">Add notes for your team</Label>
                <Textarea
                  placeholder="e.g., 'Ordered part XYZ, expecting arrival on Friday.'"
                  id="message"
                  maxLength={2000}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                />
                <Button
                  size="sm"
                  className="w-fit self-end bg-accent hover:bg-accent/90"
                  onClick={handleAddNote}
                  disabled={savingNote || !noteText.trim()}
                >
                  {savingNote ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...</> : 'Add Note'}
                </Button>
            </div>
            {notes.length > 0 && (
              <div className="space-y-2 pt-2">
                {notes.map((note) => (
                  <div key={note.id} className="rounded-md border p-3 text-sm">
                    <p className="text-xs text-muted-foreground">{new Date(note.createdAt).toLocaleString()}</p>
                    <p className="whitespace-pre-wrap break-words text-foreground">{note.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
        <SheetFooter>
            <div className="w-full flex justify-end gap-2">
                 <Button variant="outline" onClick={() => printWorkOrder(workOrder)}>Print Work Order</Button>
                 <Button className="bg-accent hover:bg-accent/90" onClick={() => setIsStatusDialogOpen(true)}>Update Status</Button>
            </div>
        </SheetFooter>
        <UpdateStatusDialog
            open={isStatusDialogOpen}
            onOpenChange={setIsStatusDialogOpen}
            workOrder={workOrder}
            onUpdated={onStatusUpdated}
        />
      </SheetContent>
    </Sheet>
  );
}
