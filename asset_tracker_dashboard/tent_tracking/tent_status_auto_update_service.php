<?php

require_once dirname(__DIR__) . '/api_helpers.php';
require_once dirname(__DIR__) . '/validators.php';
require_once __DIR__ . '/tent_workflow.php';

/**
 * Moves installed requests that are due or overdue into For Retrieval.
 *
 * Eligibility and assigned tent IDs are read exclusively from the database.
 * The caller is responsible for providing an open mysqli connection.
 */
function auto_update_due_tent_statuses(mysqli $conn): array
{
    mysqli_begin_transaction($conn);

    try {
        $stmt = db_execute($conn, "SET time_zone = '+08:00'");
        mysqli_stmt_close($stmt);

        // Repair records created by the previous workflow, which allowed assigned
        // tents to remain Pending. Invalid or conflicting records are left for
        // manual review rather than being changed speculatively.
        $stmt = db_execute(
            $conn,
            "SELECT id, tent_no, no_of_tents
             FROM tent
             WHERE status = 'Pending'
               AND tent_no IS NOT NULL
               AND TRIM(tent_no) <> ''
             FOR UPDATE"
        );
        $result = mysqli_stmt_get_result($stmt);
        $pendingAssignments = $result ? mysqli_fetch_all($result, MYSQLI_ASSOC) : [];
        mysqli_stmt_close($stmt);
        $repairedRequestIds = [];
        $repairSkippedRequests = [];

        foreach ($pendingAssignments as $pendingRequest) {
            $requestId = (int) $pendingRequest['id'];
            try {
                $tentIds = tent_parse_assignment_ids($pendingRequest['tent_no'] ?? '');
                if ($tentIds === [] || count($tentIds) !== (int) $pendingRequest['no_of_tents']) {
                    throw new InvalidArgumentException('Assigned tent count does not match the requested quantity.');
                }
                $inventory = tent_lock_inventory_rows($conn, $tentIds);
                tent_assert_not_assigned_elsewhere($conn, $requestId, $tentIds);
                foreach ($tentIds as $tentId) {
                    $inventoryStatus = trim((string) ($inventory[$tentId] ?? ''));
                    if (!tent_status_is_available($inventoryStatus) && !in_array($inventoryStatus, ['Pending', 'Installed'], true)) {
                        throw new InvalidArgumentException("Tent {$tentId} is not available for repair.");
                    }
                }
                $repairStmt = db_execute($conn, "UPDATE tent SET status = 'Installed' WHERE id = ? AND status = 'Pending'", 'i', [$requestId]);
                $requestRepaired = mysqli_stmt_affected_rows($repairStmt) === 1;
                mysqli_stmt_close($repairStmt);
                if ($requestRepaired) {
                    tent_update_inventory_statuses($conn, $tentIds, 'Installed');
                    $repairedRequestIds[] = $requestId;
                }
            } catch (InvalidArgumentException $repairError) {
                $repairSkippedRequests[] = [
                    'request_id' => $requestId,
                    'reason' => $repairError->getMessage(),
                ];
            }
        }

        $stmt = db_execute(
            $conn,
            "SELECT id, tent_no, retrieval_date
             FROM tent
             WHERE status = 'Installed'
               AND retrieval_date IS NOT NULL
               AND retrieval_date <= CURDATE()
             FOR UPDATE"
        );
        $result = mysqli_stmt_get_result($stmt);
        $requests = $result ? mysqli_fetch_all($result, MYSQLI_ASSOC) : [];
        mysqli_stmt_close($stmt);

        $updatedRequestIds = [];
        $updatedTentIds = [];
        $skippedRequests = [];

        foreach ($requests as $request) {
            $requestId = (int) $request['id'];
            $tentNumberText = trim((string) ($request['tent_no'] ?? ''));

            if ($tentNumberText === '') {
                $skippedRequests[] = [
                    'request_id' => $requestId,
                    'reason' => 'No assigned tents.',
                ];
                continue;
            }

            try {
                $tentIds = input_id_list($tentNumberText);
            } catch (InvalidArgumentException) {
                $skippedRequests[] = [
                    'request_id' => $requestId,
                    'reason' => 'Assigned tent numbers are invalid.',
                ];
                continue;
            }

            $tentStates = [];
            $compatible = true;
            foreach ($tentIds as $tentId) {
                $tentState = db_fetch_one(
                    $conn,
                    'SELECT Status FROM tent_status WHERE id = ? FOR UPDATE',
                    'i',
                    [$tentId]
                );
                if (!$tentState || !in_array($tentState['Status'], ['Installed', 'For Retrieval'], true)) {
                    $compatible = false;
                    break;
                }
                $tentStates[$tentId] = $tentState['Status'];
            }

            if (!$compatible || count($tentStates) !== count($tentIds)) {
                $skippedRequests[] = [
                    'request_id' => $requestId,
                    'reason' => 'One or more assigned tents are missing or not installed.',
                ];
                continue;
            }

            $stmt = db_execute(
                $conn,
                "UPDATE tent
                 SET status = 'For Retrieval'
                 WHERE id = ?
                   AND status = 'Installed'
                   AND retrieval_date <= CURDATE()",
                'i',
                [$requestId]
            );
            $requestUpdated = mysqli_stmt_affected_rows($stmt) === 1;
            mysqli_stmt_close($stmt);

            if (!$requestUpdated) {
                continue;
            }

            foreach ($tentStates as $tentId => $tentStatus) {
                if ($tentStatus === 'For Retrieval') {
                    continue;
                }
                $stmt = db_execute(
                    $conn,
                    "UPDATE tent_status
                     SET Status = 'For Retrieval'
                     WHERE id = ?
                       AND Status = 'Installed'",
                    'i',
                    [$tentId]
                );
                if (mysqli_stmt_affected_rows($stmt) === 1) {
                    $updatedTentIds[] = $tentId;
                }
                mysqli_stmt_close($stmt);
            }

            $updatedRequestIds[] = $requestId;
        }

        mysqli_commit($conn);

        return [
            'updated_count' => count($updatedRequestIds),
            'repaired_count' => count($repairedRequestIds),
            'repaired_request_ids' => $repairedRequestIds,
            'updated_request_ids' => $updatedRequestIds,
            'updated_tent_ids' => array_values(array_unique($updatedTentIds)),
            'skipped_count' => count($skippedRequests) + count($repairSkippedRequests),
            'skipped_requests' => array_merge($repairSkippedRequests, $skippedRequests),
        ];
    } catch (Throwable $error) {
        mysqli_rollback($conn);
        throw $error;
    }
}
