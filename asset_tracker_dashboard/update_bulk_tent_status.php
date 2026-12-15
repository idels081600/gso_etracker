<?php

require_once __DIR__ . '/app_security.php';
require_once __DIR__ . '/api_helpers.php';
require_once __DIR__ . '/validators.php';
require_once __DIR__ . '/db_asset.php';
require_once __DIR__ . '/tent_tracking/tent_workflow.php';

asset_require_auth();
asset_require_post();

try {
    $ids = input_id_list($_POST['tent_ids'] ?? []);
    $status = input_enum($_POST, 'new_status', ['Installed', 'For Retrieval', 'Retrieved', 'Long Term']);
    mysqli_begin_transaction($conn);
    tent_lock_inventory_rows($conn, $ids);

    $stmt = db_execute($conn, "SELECT id, tent_no FROM tent WHERE status IN ('Pending', 'Installed', 'For Retrieval', 'Long Term') FOR UPDATE");
    $result = mysqli_stmt_get_result($stmt);
    $selected = array_fill_keys($ids, true);
    while ($result && ($request = mysqli_fetch_assoc($result))) {
        foreach (tent_parse_assignment_ids($request['tent_no'] ?? '') as $assignedId) {
            if (isset($selected[$assignedId])) {
                mysqli_stmt_close($stmt);
                throw new InvalidArgumentException("Tent {$assignedId} belongs to an active request. Update the request instead.");
            }
        }
    }
    mysqli_stmt_close($stmt);

    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $stmt = db_execute(
        $conn,
        "UPDATE tent_status SET Status = ? WHERE id IN ({$placeholders})",
        's' . str_repeat('i', count($ids)),
        array_merge([$status], $ids)
    );
    $affected = mysqli_stmt_affected_rows($stmt);
    mysqli_stmt_close($stmt);
    mysqli_commit($conn);
    api_response(true, "Updated {$affected} tent status record(s).", ['updated_count' => $affected, 'status' => $status]);
} catch (InvalidArgumentException $error) {
    mysqli_rollback($conn);
    api_response(false, $error->getMessage(), [], 422);
} catch (Throwable $error) {
    mysqli_rollback($conn);
    api_database_error($error);
}
