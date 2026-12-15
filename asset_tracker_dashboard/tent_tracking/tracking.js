$(function () {
  // Global variables
  let updateInProgress = false;
  let queueProcessingInProgress = false;
  const MAX_RETRY_ATTEMPTS = 3;
  const MAX_QUEUE_RETRY_ATTEMPTS = 2;
  const RETRY_DELAY_BASE = 1000;
  const CLEANUP_INTERVAL = 300000; // 5 minutes
  let retryAttempts = new Map();
  let pendingUpdates = [];

  /**
   * Parses tent numbers from a cell that might contain multiple tent numbers
   * @param {string} tentText - Raw text from tent number cell
   * @returns {Array} Array of individual tent numbers
   */
  function parseTentNumbers(tentText) {
    if (!tentText || typeof tentText !== "string") {
      return [];
    }

    // Clean the text and split by common separators
    const cleaned = tentText.trim();
    if (!cleaned) {
      return [];
    }

    // Split by comma, semicolon, newline, or pipe, then clean each part
    const tentNumbers = cleaned
      .split(/[,;\n|]/)
      .map((tent) => tent.trim())
      .filter((tent) => tent.length > 0);

    return tentNumbers;
  }

  /**
   * Updates the color of date elements based on their status and triggers automatic status updates
   */
  function updateDateColors() {
    if (updateInProgress) {
      return;
    }

    updateInProgress = true;
    $.ajax({
      type: "POST",
      url: "update_status_duration.php",
      dataType: "json",
      timeout: 10000,
    })
      .done(function (response) {
        if (!response || response.success !== true) {
          showUpdateStatus(
            response?.message || "Automatic status update failed.",
            "error"
          );
          return;
        }

        const updatedCount = Number(response.data?.updated_count || 0);
        const repairedCount = Number(response.data?.repaired_count || 0);
        const skippedCount = Number(response.data?.skipped_count || 0);
        if (updatedCount > 0 || repairedCount > 0) {
          showUpdateStatus(
            `${repairedCount ? `Repaired ${repairedCount} assigned Pending request${repairedCount === 1 ? "" : "s"}. ` : ""}${updatedCount ? `Moved ${updatedCount} due request${updatedCount === 1 ? "" : "s"} to For Retrieval.` : ""}`,
            "success"
          );
          window.setTimeout(() => window.location.reload(), 700);
          return;
        }

        if (skippedCount > 0) {
          showUpdateStatus(
            `${skippedCount} request${skippedCount === 1 ? " needs" : "s need"} assignment review.`,
            "warning"
          );
        }

        syncStatusDropdowns();
      })
      .fail(function (xhr, status) {
        const message =
          xhr.responseJSON?.message ||
          (status === "timeout"
            ? "Automatic status check timed out. It will retry shortly."
            : "Automatic status check failed. It will retry shortly.");
        showUpdateStatus(message, "error");
      })
      .always(function () {
        updateInProgress = false;
      });
    return;

    const today = moment();
    const tomorrow = moment().add(1, "day");
    void("=== DATE CHECKING SESSION STARTED ===");
    void("Today's date (Local):", today.format("YYYY-MM-DD HH:mm:ss"));
    void(
      "Tomorrow's date (Local):",
      tomorrow.format("YYYY-MM-DD HH:mm:ss")
    );

    let redDates = [];
    let orangeDates = [];
    let processedDates = [];

    try {
      $(".retrieval-date").each(function (index) {
        try {
          const $element = $(this);
          const dateText = $element.text().trim();

          void(`\n--- Processing retrieval date #${index + 1} ---`);
          void("Raw date text:", `"${dateText}"`);

          // Validate date text is not empty
          if (!dateText) {
            console.warn("❌ Empty date text found, skipping element");
            $element.css("color", "");
            return true;
          }

          // Parse and validate date using local time
          const date = moment(dateText);
          void(
            "Parsed date (Local):",
            date.isValid() ? date.format("YYYY-MM-DD HH:mm:ss") : "INVALID"
          );

          if (!date.isValid()) {
            console.warn(
              `❌ Invalid date format: "${dateText}", skipping element`
            );
            $element.css("color", "");
            return true;
          }

          const row = $element.closest("tr");

          // Validate row exists
          if (row.length === 0) {
            console.warn("❌ No parent row found for date element, skipping");
            return true;
          }

          const dropdown = row.find("select.status-dropdown");

          // Validate dropdown exists
          if (dropdown.length === 0) {
            console.warn("❌ No status dropdown found in row, skipping");
            $element.css("color", "");
            return true;
          }

          const selectedOption = dropdown.find(":selected");
          const selectedValue = selectedOption.val();
          const id = selectedOption.data("id");
          const tentText = row.find("td:first").text().trim();

          // Parse multiple tent numbers
          const tentNumbers = parseTentNumbers(tentText);

          void("Raw tent text:", `"${tentText}"`);
          void("Parsed tent numbers:", tentNumbers);
          void("Current status:", `"${selectedValue}"`);
          void("Data ID:", id);

          // Validate selection exists and has value
          if (!selectedValue || selectedValue.trim() === "") {
            console.warn("❌ No status selected or empty status value");
            $element.css("color", "");
            return true;
          }

          // Validate ID exists
          if (!id || id === undefined) {
            console.warn(
              "❌ No data-id found for selected option in dropdown, skipping"
            );
            $element.css("color", "");
            return true;
          }

          // Date comparison logic
          const todayStartOfDay = moment().startOf("day");
          const tomorrowStartOfDay = moment().add(1, "day").startOf("day");
          const dateStartOfDay = moment(dateText).startOf("day");

          const isToday = dateStartOfDay.isSame(todayStartOfDay, "day");
          const isTomorrow = dateStartOfDay.isSame(tomorrowStartOfDay, "day");
          const isPast = dateStartOfDay.isBefore(todayStartOfDay, "day");

          void("Is today?", isToday);
          void("Is tomorrow?", isTomorrow);
          void("Is in the past?", isPast);

          // Define which statuses can be auto-updated
          const autoUpdateStatuses = ["Installed", "Pending"];
          const canAutoUpdate = autoUpdateStatuses.includes(selectedValue);
          void(
            "Can auto-update:",
            canAutoUpdate,
            "(Status must be 'Installed' or 'Pending')"
          );

          let finalDiffDays;
          let colorStatus = "";
          let actionTaken = "";

          if (isPast) {
            // Date is in the past (overdue)
            finalDiffDays = -1;
            colorStatus = "🔴 RED (Overdue)";
            $element.css("color", "red");
            actionTaken = "→ Overdue (no auto-update)";
          } else if (isToday) {
            // Date is today
            finalDiffDays = 0;
            colorStatus = "🟠 ORANGE (Due Today)";
            $element.css("color", "orange");

            // Process each tent number separately if we can auto-update
            if (tentNumbers.length > 0 && canAutoUpdate) {
              tentNumbers.forEach((tentNo) => {
                orangeDates.push({
                  tent_no: tentNo,
                  id: id,
                  row: row,
                  dateText: dateText,
                  selectedValue: selectedValue,
                  originalTentText: tentText, // Keep original for reference
                });
              });
              actionTaken = `→ Queued ${tentNumbers.length} tent(s) for auto-update to 'For Retrieval'`;
            } else {
              actionTaken =
                tentNumbers.length === 0
                  ? "→ No tent numbers found, cannot auto-update"
                  : "→ Status cannot be auto-updated";
            }
          } else if (isTomorrow) {
            // Date is tomorrow
            finalDiffDays = 1;
            colorStatus = "🟡 YELLOW (Due Tomorrow)";
            $element.css("color", "orange");
            actionTaken = "→ Due tomorrow, no action needed yet";
          } else {
            // Date is in the future (more than 1 day ahead)
            finalDiffDays = Math.ceil(
              (dateStartOfDay.valueOf() - todayStartOfDay.valueOf()) /
                (1000 * 3600 * 24)
            );
            colorStatus = "⚪ NORMAL (Future Date)";
            $element.css("color", "");
            actionTaken = "→ No action needed";
          }

          void("FINAL DAYS DIFFERENCE USED:", finalDiffDays);
          void("Color status:", colorStatus);
          void("Action:", actionTaken);

          // Store processed date info for summary
          processedDates.push({
            index: index + 1,
            dateText: dateText,
            parsedDate: date.format("YYYY-MM-DD"),
            tentNumbers: tentNumbers,
            originalTentText: tentText,
            status: selectedValue,
            diffDays: finalDiffDays,
            colorStatus: colorStatus,
            actionTaken: actionTaken,
          });
        } catch (elementError) {
          console.error("❌ Error processing date element:", elementError);
          // Reset color on error to prevent stale styling
          $(this).css("color", "");
        }
      });

      void("\n=== PROCESSING SUMMARY ===");
      void(`Total dates processed: ${processedDates.length}`);
      void(`Red date entries (overdue): ${redDates.length}`);
      void(`Orange date entries (due today): ${orangeDates.length}`);

      if (processedDates.length > 0) {
        void("\n=== DETAILED SUMMARY ===");
        processedDates.forEach((date) => {
          void(
            `${date.index}. ${date.dateText} | Tents: [${date.tentNumbers.join(
              ", "
            )}] | Status: ${date.status} | ${date.colorStatus} | ${
              date.actionTaken
            }`
          );
        });
      }

      void("=== DATE CHECKING SESSION COMPLETED ===\n");

      // Process updates with proper error handling (only orange dates now)
      processStatusUpdates([], orangeDates);
    } catch (error) {
      console.error("❌ Error in updateDateColors:", error);
      showUpdateStatus(
        "Error checking date statuses. Please refresh the page.",
        "error"
      );
    } finally {
      // Ensure updateInProgress is reset even if an error occurs
      if (redDates.length === 0 && orangeDates.length === 0) {
        updateInProgress = false;
        hideUpdateStatus();
      }
    }
  }

  /**
   * Processes status updates for red and orange dates
   * @param {Array} redDates - Array of overdue date items
   * @param {Array} orangeDates - Array of due today date items
   */
  function processStatusUpdates(redDates, orangeDates) {
    const totalUpdates = redDates.length + orangeDates.length;
    let completedUpdates = 0;

    if (totalUpdates === 0) {
      updateInProgress = false;
      hideUpdateStatus();
      return;
    }

    void(
      `🔄 Processing ${totalUpdates} status updates (individual tent entries)...`
    );

    // Group by unique combinations of ID and status to avoid duplicate requests
    const groupedRedDates = groupDatesByIdAndStatus(redDates);
    const groupedOrangeDates = groupDatesByIdAndStatus(orangeDates);

    const totalGroups = groupedRedDates.length + groupedOrangeDates.length;
    let completedGroups = 0;

    // Process red dates (overdue)
    if (groupedRedDates.length > 0) {
      groupedRedDates.forEach((group) => {
        void(
          `📤 Sending ${group.dates.length} red tent entries for ID ${group.id} to 'Retrieved'`
        );
        makeAjaxRequestWithRetry(
          {
            type: "POST",
            url: "update_status_duration.php",
            data: {
              redDates: JSON.stringify(group.dates),
            },
            timeout: 10000,
            dataType: "json",
          },
          `red_${group.id}`
        )
          .then((response) => {
            handleUpdateSuccess(group.dates, "Retrieved", response);
            completedGroups++;
            checkAllUpdatesComplete(completedGroups, totalGroups);
          })
          .catch((error) => {
            handleUpdateError(group.dates, error, `red_${group.id}`);
            completedGroups++;
            checkAllUpdatesComplete(completedGroups, totalGroups);
          });
      });
    }

    // Process orange dates (due today)
    if (groupedOrangeDates.length > 0) {
      groupedOrangeDates.forEach((group) => {
        void(
          `📤 Sending ${group.dates.length} orange tent entries for ID ${group.id} to 'For Retrieval'`
        );
        makeAjaxRequestWithRetry(
          {
            type: "POST",
            url: "update_status_duration.php",
            data: {
              orangeDates: JSON.stringify(group.dates),
            },
            timeout: 10000,
            dataType: "json",
          },
          `orange_${group.id}`
        )
          .then((response) => {
            handleUpdateSuccess(group.dates, "For Retrieval", response);
            completedGroups++;
            checkAllUpdatesComplete(completedGroups, totalGroups);
          })
          .catch((error) => {
            handleUpdateError(group.dates, error, `orange_${group.id}`);
            completedGroups++;
            checkAllUpdatesComplete(completedGroups, totalGroups);
          });
      });
    }
  }

  /**
   * Groups dates by ID and status to avoid duplicate requests
   * @param {Array} dates - Array of date objects
   * @returns {Array} Array of grouped objects
   */
  function groupDatesByIdAndStatus(dates) {
    const groups = new Map();

    dates.forEach((date) => {
      const key = `${date.id}_${date.selectedValue}`;
      if (!groups.has(key)) {
        groups.set(key, {
          id: date.id,
          status: date.selectedValue,
          dates: [],
        });
      }
      groups.get(key).dates.push(date);
    });

    return Array.from(groups.values());
  }

  /**
   * Makes AJAX requests with automatic retry logic
   * @param {Object} ajaxConfig - jQuery AJAX configuration object
   * @param {string} requestType - Type of request for tracking
   * @param {number} retryCount - Current retry attempt number
   * @returns {Promise} Promise that resolves on success or rejects after max retries
   */
  function makeAjaxRequestWithRetry(ajaxConfig, requestType, retryCount = 0) {
    return new Promise((resolve, reject) => {
      const requestKey = `${requestType}_${Date.now()}_${retryCount}`;

      void(
        `📡 Making AJAX request (${requestType}), attempt ${retryCount + 1}`
      );

      if (!ajaxConfig || !ajaxConfig.url) {
        reject({
          error: "Invalid AJAX configuration",
          requestType: requestType,
        });
        return;
      }

      $.ajax(ajaxConfig)
        .done(function (response) {
          void(`✅ AJAX success (${requestType}):`, response);
          retryAttempts.delete(requestKey);
          resolve(response);
        })
        .fail(function (xhr, status, error) {
          console.error(
            `❌ AJAX error (${requestType}):`,
            status,
            error,
            xhr.responseText
          );

          if (retryCount < MAX_RETRY_ATTEMPTS) {
            const delay = RETRY_DELAY_BASE * Math.pow(2, retryCount);

            void(`🔄 Retrying in ${delay}ms...`);
            showUpdateStatus(
              `Request failed, retrying in ${Math.ceil(delay / 1000)}s...`,
              "warning"
            );

            retryAttempts.set(requestKey, {
              requestType: requestType,
              retryCount: retryCount + 1,
              timestamp: Date.now(),
            });

            setTimeout(() => {
              makeAjaxRequestWithRetry(ajaxConfig, requestType, retryCount + 1)
                .then(resolve)
                .catch(reject);
            }, delay);
          } else {
            retryAttempts.delete(requestKey);
            reject({
              xhr: xhr,
              status: status,
              error: error,
              requestType: requestType,
              responseText: xhr.responseText,
            });
          }
        });
    });
  }

  /**
   * Handles successful update responses
   * @param {Array} dates - Array of date items that were updated
   * @param {string} newStatus - New status value to set
   * @param {Object} response - Server response object
   */
  function handleUpdateSuccess(dates, newStatus, response) {
    try {
      // Get unique tent numbers for logging
      const uniqueTentNumbers = [...new Set(dates.map((d) => d.tent_no))];
      void(
        `✅ Successfully updated tent(s) [${uniqueTentNumbers.join(
          ", "
        )}] to ${newStatus}`
      );

      // Validate response
      if (response && response.error) {
        console.error("❌ Server returned error:", response.error);
        handleUpdateError(
          dates,
          {
            error: response.error,
          },
          "server"
        );
        return;
      }

      // Update DOM to reflect changes - group by row to avoid multiple updates to same dropdown
      const rowsToUpdate = new Set();
      dates.forEach((dateItem) => {
        if (dateItem.row && dateItem.row.length > 0) {
          rowsToUpdate.add(dateItem.row[0]);
        }
      });

      rowsToUpdate.forEach((rowElement) => {
        try {
          const $row = $(rowElement);
          const dropdown = $row.find("select.status-dropdown");

          if (dropdown.length > 0) {
            dropdown.val(newStatus);

            // Add visual feedback
            $row.addClass("status-updated");
            setTimeout(() => {
              $row.removeClass("status-updated");
            }, 2000);
          }
        } catch (itemError) {
          console.error("❌ Error updating individual row:", itemError);
        }
      });

      showUpdateStatus(
        `Updated ${uniqueTentNumbers.length} tent record(s) to ${newStatus} (${dates.length} entries)`,
        "success"
      );
    } catch (error) {
      console.error("❌ Error in handleUpdateSuccess:", error);
      showUpdateStatus(
        "Update completed but with errors. Please refresh to verify.",
        "warning"
      );
    }
  }

  /**
   * Handles update errors and applies error styling
   * @param {Array} dates - Array of date items that failed to update
   * @param {Object} error - Error object
   * @param {string} requestType - Type of request that failed
   */
  function handleUpdateError(dates, error, requestType) {
    try {
      const uniqueTentNumbers = [...new Set(dates.map((d) => d.tent_no))];
      console.error(
        `❌ Failed to update tent(s) [${uniqueTentNumbers.join(
          ", "
        )}] after ${MAX_RETRY_ATTEMPTS} attempts:`,
        error
      );

      // Add error styling to affected rows
      const rowsToUpdate = new Set();
      dates.forEach((dateItem) => {
        if (dateItem.row && dateItem.row.length > 0) {
          rowsToUpdate.add(dateItem.row[0]);
        }
      });

      rowsToUpdate.forEach((rowElement) => {
        try {
          const $row = $(rowElement);
          $row.addClass("status-error");
          setTimeout(() => {
            $row.removeClass("status-error");
          }, 5000);
        } catch (itemError) {
          console.error("❌ Error adding error styling to row:", itemError);
        }
      });

      showUpdateStatus(
        `Failed to update ${uniqueTentNumbers.length} tent record(s). Please refresh and try again.`,
        "error"
      );

      // Queue for retry on next interval (only if not a server error)
      if (requestType !== "server") {
        queueFailedUpdate(dates, requestType);
      }
    } catch (error) {
      console.error("❌ Error in handleUpdateError:", error);
    }
  }

  /**
   * Checks if all updates are complete and processes queued updates if needed
   */
  function checkAllUpdatesComplete(completed, total) {
    try {
      void(`📊 Update groups completed: ${completed}/${total}`);

      if (completed >= total) {
        if (pendingUpdates.length > 0 && !queueProcessingInProgress) {
          void(`🔄 Processing ${pendingUpdates.length} queued updates`);
          queueProcessingInProgress = true;
          const queued = [...pendingUpdates];
          pendingUpdates = [];

          setTimeout(() => {
            processQueuedUpdates(queued);
          }, 1000);
        } else {
          updateInProgress = false;
          hideUpdateStatus();
          void("✅ All updates completed successfully");
        }
      }
    } catch (error) {
      console.error("❌ Error in checkAllUpdatesComplete:", error);
      updateInProgress = false;
      queueProcessingInProgress = false;
      hideUpdateStatus();
    }
  }

  /**
   * Queues failed updates for retry with retry count tracking
   */
  function queueFailedUpdate(dates, requestType) {
    try {
      if (Array.isArray(dates) && dates.length > 0) {
        pendingUpdates.push({
          dates: dates,
          requestType: requestType,
          timestamp: Date.now(),
          retryCount: 0,
        });
        const uniqueTentNumbers = [...new Set(dates.map((d) => d.tent_no))];
        void(
          `📋 Queued ${uniqueTentNumbers.length} failed tent updates for retry`
        );
      }
    } catch (error) {
      console.error("❌ Error queuing failed update:", error);
    }
  }

  /**
   * Processes queued updates with retry limit to prevent infinite recursion
   */
  function processQueuedUpdates(queuedUpdates) {
    try {
      if (!Array.isArray(queuedUpdates) || queuedUpdates.length === 0) {
        queueProcessingInProgress = false;
        return;
      }

      let processedCount = 0;
      const totalQueued = queuedUpdates.length;

      queuedUpdates.forEach((update) => {
        try {
          if (update.retryCount >= MAX_QUEUE_RETRY_ATTEMPTS) {
            const uniqueTentNumbers = [
              ...new Set(update.dates.map((d) => d.tent_no)),
            ];
            console.warn(
              `⚠️ Queue retry limit reached for tent(s) [${uniqueTentNumbers.join(
                ", "
              )}], skipping`
            );
            processedCount++;
            if (processedCount >= totalQueued) {
              queueProcessingInProgress = false;
            }
            return;
          }

          update.retryCount++;

          if (update.requestType.startsWith("red")) {
            processStatusUpdates(update.dates, []);
          } else if (update.requestType.startsWith("orange")) {
            processStatusUpdates([], update.dates);
          }

          processedCount++;
          if (processedCount >= totalQueued) {
            queueProcessingInProgress = false;
          }
        } catch (updateError) {
          console.error(
            "❌ Error processing queued update:",
            updateError,
            update
          );
          processedCount++;
          if (processedCount >= totalQueued) {
            queueProcessingInProgress = false;
          }
        }
      });
    } catch (error) {
      console.error("❌ Error in processQueuedUpdates:", error);
      queueProcessingInProgress = false;
    }
  }

  // ... (rest of the utility functions remain the same) ...

  /**
   * Shows update status messages to the user
   */
  function showUpdateStatus(message, type) {
    try {
      let statusElement = $("#update-status-indicator");

      if (statusElement.length === 0) {
        statusElement = $(`
                    <div id="update-status-indicator" class="alert alert-info" style="
                        position: fixed;
                        top: 20px;
                        right: 20px;
                        z-index: 9999;
                        min-width: 300px;
                        display: none;
                    ">
                        <span class="status-message"></span>
                        <div class="spinner-border spinner-border-sm ms-2" role="status" style="display: none;">
                            <span class="visually-hidden">Loading...</span>
                        </div>
                    </div>
                `);
        $("body").append(statusElement);
      }

      statusElement.removeClass(
        "alert-info alert-success alert-warning alert-danger"
      );
      statusElement.addClass(`alert-${type === "error" ? "danger" : type}`);
      statusElement.find(".status-message").text(message);

      if (type === "info") {
        statusElement.find(".spinner-border").show();
      } else {
        statusElement.find(".spinner-border").hide();
      }

      statusElement.fadeIn();

      if (type === "success" || type === "warning") {
        setTimeout(() => {
          hideUpdateStatus();
        }, 3000);
      }
    } catch (error) {
      console.error("❌ Error showing update status:", error);
    }
  }

  function hideUpdateStatus() {
    try {
      const statusElement = $("#update-status-indicator");
      if (statusElement.length > 0) {
        statusElement.fadeOut();
      }
    } catch (error) {
      console.error("❌ Error hiding update status:", error);
    }
  }

  function cleanupOldRetryAttempts() {
    try {
      const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
      let cleanedCount = 0;

      for (const [key, attempt] of retryAttempts.entries()) {
        if (attempt.timestamp < tenMinutesAgo) {
          retryAttempts.delete(key);
          cleanedCount++;
        }
      }

      if (false && cleanedCount > 0) {
        void(`🧹 Cleaned up ${cleanedCount} old retry attempts`);
      }
    } catch (error) {
      console.error("❌ Error cleaning up retry attempts:", error);
    }
  }

  function syncStatusDropdowns() {
    try {
      $.ajax({
        url: "../fetch_all_tent_status.php",
        type: "GET",
        dataType: "json",
        timeout: 5000,
        success: function (data) {
          try {
            if (Array.isArray(data)) {
              data.forEach((item) => {
                try {
                  if (item && item.id !== undefined) {
                    const dropdown = $(
                      `.status-dropdown option[data-id="${item.id}"]`
                    ).parent();

                    if (dropdown.length > 0 && dropdown.val() !== item.status) {
                      dropdown.val(item.status);
                    }
                  }
                } catch (itemError) {
                  console.error(
                    "❌ Error syncing individual dropdown:",
                    itemError,
                    item
                  );
                }
              });
            } else {
              console.warn(
                "⚠️ Invalid data format received from server:",
                data
              );
            }
          } catch (processError) {
            console.error("❌ Error processing sync data:", processError);
          }
        },
        error: function (xhr, status, error) {
          console.error("❌ Failed to sync status dropdowns:", status, error);
          if (status !== "timeout") {
            console.error("Sync error details:", xhr.responseText);
          }
        },
      });
    } catch (error) {
      console.error("❌ Error in syncStatusDropdowns:", error);
    }
  }

  // Initialize the system with error handling
  try {
    updateDateColors();
  } catch (initError) {
    console.error("❌ Error during initialization:", initError);
    showUpdateStatus(
      "System initialization failed. Please refresh the page.",
      "error"
    );
  }

  // Set up intervals
  const syncInterval = setInterval(() => {
    try {
      syncStatusDropdowns();
    } catch (error) {
      console.error("❌ Error in syncStatusDropdowns interval:", error);
    }
  }, 60000);

  const cleanupInterval = setInterval(() => {
    try {
      cleanupOldRetryAttempts();
    } catch (error) {
      console.error("❌ Error in cleanup interval:", error);
    }
  }, CLEANUP_INTERVAL);

  // Handle page visibility changes
  document.addEventListener("visibilitychange", function () {
    try {
      if (!document.hidden && !updateInProgress) {
        updateDateColors();
        syncStatusDropdowns();
      }
    } catch (error) {
      console.error("❌ Error handling visibility change:", error);
    }
  });

  // Cleanup on page unload
  window.addEventListener("beforeunload", function () {
    try {
      clearInterval(syncInterval);
      clearInterval(cleanupInterval);
      updateInProgress = false;
      queueProcessingInProgress = false;
      retryAttempts.clear();
      pendingUpdates = [];
    } catch (error) {
      console.error("❌ Error during cleanup:", error);
    }
  });

  /**
   * Manual refresh function for debugging
   */
  window.debugUpdateDateColors = function () {
    updateInProgress = false; // Reset in case it's stuck
    queueProcessingInProgress = false; // Reset queue processing flag
    updateDateColors();
  };

});

$(function () {
  var dropdowns = document.querySelectorAll(".dropdown");
  dropdowns.forEach(function (dropdown) {
    dropdown.addEventListener("click", function (event) {
      this.querySelector(".dropdown-menu").classList.toggle("active");
      this.classList.toggle("open");
    });
  });
  document.addEventListener("click", function (event) {
    if (!event.target.closest(".dropdown")) {
      var activeDropdowns = document.querySelectorAll(".dropdown-menu.active");
      activeDropdowns.forEach(function (activeDropdown) {
        activeDropdown.classList.remove("active");
        activeDropdown.closest(".dropdown").classList.remove("open");
      });
    }
  });
});

// Datepicker initialization
$(function () {
  $("#datepicker1").datepicker();
});

// Popup/modal logic
$(function () {
  function normalizeBootstrapModalState() {
    window.setTimeout(function () {
      var openModals = document.querySelectorAll(".modal.show");
      var backdrops = Array.from(document.querySelectorAll(".modal-backdrop"));

      if (openModals.length === 0) {
        backdrops.forEach(function (backdrop) {
          backdrop.remove();
        });
        document.body.classList.remove("modal-open");
        document.body.style.removeProperty("overflow");
        document.body.style.removeProperty("padding-right");
        document.documentElement.style.removeProperty("overflow");
        return;
      }

      if (openModals.length === 1 && backdrops.length > 1) {
        backdrops.slice(0, -1).forEach(function (backdrop) {
          backdrop.remove();
        });
      }
    }, 350);
  }

  document.addEventListener("hidden.bs.modal", normalizeBootstrapModalState);
  document.addEventListener("shown.bs.modal", normalizeBootstrapModalState);
  document.addEventListener("click", function (event) {
    if (event.target.closest('[data-bs-dismiss="modal"]')) {
      normalizeBootstrapModalState();
    }
  });
  window.addEventListener("pageshow", normalizeBootstrapModalState);

  $(".popup .close-btn").on("click", function () {
    $(".popup").removeClass("active");
    $(".overlay").hide();
  });
  $("#UpdateButton").on("click", function () {
    $(".popup3").addClass("active");
    $(".overlay").show();
  });
  $(".popup3 .close-btn").on("click", function () {
    $(".popup3").removeClass("active");
    $(".overlay").hide();
  });
  $(".popup1 .close-btn").on("click", function () {
    $(".popup1").removeClass("active");
    $(".overlay").hide();
  });
  $(document).on("click", ".viewButton", function () {
    var id = $(this).data("id");
    // Fetch data for the selected row
    $.get("../fetch_data.php", { id: id }, function (data) {
      if (typeof data === "string") data = JSON.parse(data);
      // Populate the new Bootstrap 5 modal fields
      $("#viewEditTentNo").val(data.tent_no);
      $("#viewEditDate").val(data.date);
      $("#viewEditRetrievalDate").val(data.retrieval_date);
      $("#viewEditName").val(data.name);
      var contactNumber = String(data.Contact_no || "").trim();
      if (/^09\d{9}$/.test(contactNumber)) {
        contactNumber = "+63" + contactNumber.slice(1);
      }
      $("#viewEditContactNo").val(contactNumber);
      $("#viewEditNoOfTents").val(data.no_of_tents);
      $("#viewEditPurpose").val(data.purpose);
      $("#viewEditLocation").val(data.location);
      $("#viewEditStatus").val(data.status);
      $("#viewEditAddress").val(data.address);
      // Pre-select boxes based on tent_no
      $('#viewEditModal .box').removeClass('selected current-assignment').attr('aria-pressed', 'false');
      if (data.tent_no) {
        var tentNumbers = data.tent_no.split(',').map(n => parseInt(n.trim())).filter(n => !isNaN(n));
        tentNumbers.forEach(num => {
          $('#viewEditModal .box[data-box="' + num + '"]').addClass('selected current-assignment').attr('aria-pressed', 'true');
        });
        // Ensure the field reflects the selected boxes (sorted)
        $("#viewEditTentNo").val(tentNumbers.sort((a,b) => a - b).join(','));
      }
      updateEditTentSelectionUI();
      // Show the new Bootstrap 5 modal
      var modal = bootstrap.Modal.getOrCreateInstance(document.getElementById("viewEditModal"));
      modal.show();
    });
  });
  // Clear popup inputs on close
  $(".popup .close-btn").on("click", function () {
    $(".popup .form input[type='text']").val("");
    $(".popup").removeClass("active");
  });
  // Overlay click closes popups
  $(".overlay").on("click", function () {
    $(".popup, .popup1, .popup3").removeClass("active");
    $(this).hide();
  });
  // Escape key closes popups
  $(document).on("keydown", function (event) {
    if (event.key === "Escape") {
      $(".popup, .popup1, .popup3").removeClass("active");
      $(".overlay").hide();
    }
  });
});

// Enter key navigation in form
$(function () {
  $('.form input[type="text"]').on("keydown", function (event) {
    if (event.keyCode === 13) {
      event.preventDefault();
      var inputs = $('.form input[type="text"]');
      var idx = inputs.index(this);
      if (idx + 1 < inputs.length) {
        inputs[idx + 1].focus();
      }
    }
  });
});

// AJAX for viewButton to fetch data and populate form
$(function () {
  $(".viewButton").on("click", function () {
    var id = $(this).data("id");
    $("#id").val(id);
    $.get("../fetch_data.php", { id: id }, function (data) {
      if (typeof data === "string") data = JSON.parse(data);
      populateForm(data);
    });
  });
});

function populateForm(data) {
  $("#tentno").val(data.tent_no);
  $("#tent_no1").val(data.no_of_tents);
  $("#datepicker1").val(data.date);
  $("#name1").val(data.name);
  $("#contact1").val(data.Contact_no);
  $("#tent_duration1").val(data.retrieval_date);
  // Purpose dropdown
  var purposeOptions = [
    "Wake",
    "Birthday",
    "Wedding",
    "Baptism",
    "Personal",
    "Private",
    "Church",
    "School",
    "LGU",
    "Province",
    "City Government",
    "Municipalities",
  ];
  var $purposeDropdown = $("#purpose1");
  $purposeDropdown.empty();
  $.each(purposeOptions, function (_, option) {
    $purposeDropdown.append($("<option>", { value: option, text: option }));
  });
  $purposeDropdown.val(data.purpose);
  // Location dropdown
  var locationOptions = [
    "Bool",
    "Booy",
    "Cabawan",
    "Cogon",
    "Dao",
    "Dampas",
    "Manga",
    "Mansasa",
    "Poblacion I",
    "Poblacion II",
    "Poblacion III",
    "San Isidro",
    "Taloto",
    "Tiptip",
    "Ubujan",
    "Outside Tagbilaran",
  ];
  var $locationDropdown = $("#Location1");
  $locationDropdown.empty();
  $.each(locationOptions, function (_, option) {
    $locationDropdown.append($("<option>", { value: option, text: option }));
  });
  $locationDropdown.val(data.location);
  $("#other1").val(data.location);
  var initialTentNo = parseInt(data.no_of_tents) || 0;
  clickLimit = initialTentNo;
  $("#tent_no1").trigger("input");
}

// Box status and click logic
$(function () {
  var clickLimit = 0;
  var dropdown = document.querySelector(".status-dropdown");
  function updateBoxStatus() {
    $.get("../fetch_tent_status.php", function (data) {
      data = typeof data === "string" ? JSON.parse(data) : data;
      data.forEach(function (item) {
        // Color boxes in the modal
        var box = $('#viewEditModal .box[data-box="' + item.id + '"]');
        if (box.length) {
          box.removeClass("green red orange blue");
          if (["On Stock", "On_Stock", "Available", "Retrieved", "null", ""].includes(item.Status)) {
            box.addClass("green").attr("aria-disabled", "false");
          } else if (item.Status === "Installed") {
            box.addClass("red").attr("aria-disabled", "true");
          } else if (item.Status === "For Retrieval") {
            box.addClass("orange").attr("aria-disabled", "true");
          } else if (item.Status === "Long Term") {
            box.addClass("blue").attr("aria-disabled", "true");
          }
        }
      });
      updateEditTentSelectionUI();
    });
  }
  if (dropdown) {
    dropdown.addEventListener("change", function () {
      var selectedStatus = this.value;
      var tentNumbers = $("#tentno").val().split(",").map(Number);
      tentNumbers.forEach(function (tentNumber) {
        $.post(
          "../update_tent_status.php",
          { tentno: tentNumber, status: selectedStatus },
          function (resp) {
            // Optionally handle response
          }
        );
      });
      updateBoxStatus();
    });
  }
  $("#tent_no1").on("input", function () {
    clickLimit = parseInt($(this).val()) || 0;
  });
  // Update box status when modal is shown
  $("#viewEditModal").on("shown.bs.modal", function () {
    updateBoxStatus();
  });
  updateBoxStatus();
});

// Set hidden id on edit
$(function () {
  $(".viewButton").on("click", function () {
    var id = $(this).data("id");
    $("#id").val(id);
  });
});

// Location/Other change AJAX
$(function () {
  var locationSelect = document.getElementById("Location1");
  var otherInput = document.getElementById("other1");
  if (otherInput && locationSelect) {
    otherInput.addEventListener("change", updateRecord);
    locationSelect.addEventListener("change", updateRecord);
  }
  function updateRecord() {
    var id = document.getElementById("id").value;
    var otherValue = otherInput.value;
    var locationValue = locationSelect.value;
    var formData = new FormData();
    formData.append("id", id);
    formData.append("other1", otherValue);
    formData.append("Location1", locationValue);
    fetch("update_data.php", {
      method: "POST",
      body: formData,
    })
      .then((response) => response.text())
      .then((result) => {
      })
      .catch((error) => {
        console.error("Error:", error);
      });
  }
});

// Status dropdown AJAX
$(function () {
  $(".status-dropdown").on("focus", function () {
    $(this).data("previous-status", $(this).val());
  }).change(function () {
    var dropdown = $(this);
    var id = $(this).find(":selected").attr("data-id");
    var status = $(this).val();
    $.ajax({
      url: "../update_status.php",
      type: "POST",
      data: { id: id, status: status },
      success: function (response) {
        var result = typeof response === "string" ? JSON.parse(response) : response;
        if (!result.success) {
          window.alert(result.message || "The status could not be updated.");
          window.location.reload();
          return;
        }
        window.location.reload();
      },
      error: function (xhr, status, error) {
        console.error(xhr.responseText);
        dropdown.val(dropdown.data("previous-status"));
        window.alert(xhr.responseJSON?.message || "The status could not be updated.");
        window.location.reload();
      },
    });
  });
});

// Delete button AJAX
$(document).on("click", ".deleteButton", function () {
  var rowId = $(this).data("id");
  if (confirm("Are you sure you want to delete this record?")) {
    $.ajax({
      url: "../delete_data.php",
      type: "POST",
      data: { id: rowId },
      success: function (response) {
        window.location.href = "tracking.php";
      },
      error: function (xhr, status, error) {
        console.error(xhr.responseText);
      },
    });
  }
});

// Box status for .boxs
$(function () {
  var boxesContainer = document.querySelector(".boxs");
  if (!boxesContainer) return;
  function updateBoxStatus() {
    $.get("../fetch_tent_status.php", function (data) {
      data = typeof data === "string" ? JSON.parse(data) : data;
      data.forEach(function (item) {
        var box = document.getElementById("box_" + item.id);
        if (box) {
          box.className = "box";
          if (["On Stock", "On_Stock", "Available", "Retrieved", "null", ""].includes(item.Status)) {
            box.classList.add("green");
          } else if (item.Status === "Installed") {
            box.classList.add("red");
          } else if (item.Status === "For Retrieval") {
            box.classList.add("orange");
          } else if (item.Status === "Long Term") {
            box.classList.add("blue");
          }
        }
      });
    });
  }
  for (let i = 1; i <= 300; i++) {
    const box = document.createElement("div");
    box.className = "box";
    box.id = "box_" + i;
    box.textContent = i;
    boxesContainer.appendChild(box);
  }
  updateBoxStatus();
});

// Hide .form-element-other1
$(function () {
  $(".form-element-other1").hide();
});

// Multi-select boxes up to viewEditNoOfTents value (accumulate selections)
function updateEditTentSelectionUI(message) {
  var selectedCount = $("#viewEditModal .box.selected").length;
  var requestedCount = parseInt($("#viewEditNoOfTents").val()) || 0;
  $("#editSelectedTentCount").text(selectedCount);
  $("#editSelectedTentLabel").text(selectedCount === 1 ? "selected" : "selected");
  $("#viewEditModal .box").each(function () {
    $(this).attr("aria-pressed", $(this).hasClass("selected") ? "true" : "false");
  });
  $("#editTentSelectionMessage").text(
    message || (selectedCount > 0 && requestedCount && selectedCount !== requestedCount
      ? "Select " + requestedCount + " tent" + (requestedCount === 1 ? "" : "s") + " before saving."
      : "")
  );
}

$(document).on("click", "#viewEditModal .box", function () {
  if (!$(this).hasClass("green") && !$(this).hasClass("current-assignment")) return;
  var clickLimit = parseInt($("#viewEditNoOfTents").val()) || 1;
  var selectedBoxes = $("#viewEditModal .box.selected");
  var isSelected = $(this).hasClass("selected");
  if (!isSelected && selectedBoxes.length >= clickLimit) {
    updateEditTentSelectionUI("Selection limit reached. Increase the requested quantity to select more tents.");
    return;
  }

  $(this).toggleClass("selected");

  // Get all selected box numbers
  var allSelectedNumbers = $("#viewEditModal .box.selected")
    .map(function () {
      return $(this).data("box");
    })
    .get()
    .sort(function(a, b) { return a - b; }) // Sort numerically
    .join(",");

  $("#viewEditTentNo").val(allSelectedNumbers);
  if (allSelectedNumbers && $("#viewEditStatus").val() === "Pending") {
    $("#viewEditStatus").val("Installed");
  }
  updateEditTentSelectionUI();
});

// Deselect boxes if viewEditNoOfTents value is lowered below current selection
$("#viewEditNoOfTents").on("input", function () {
  var clickLimit = parseInt($(this).val()) || 1;
  var selectedBoxes = $("#viewEditModal .box.selected");
  if (selectedBoxes.length > clickLimit) {
    // Deselect boxes from the end
    selectedBoxes.slice(clickLimit).removeClass("selected");
    // Update Tent No. field
    var selectedNumbers = $("#viewEditModal .box.selected")
      .map(function () {
        return $(this).data("box");
      })
      .get()
      .join(",");
    $("#viewEditTentNo").val(selectedNumbers);
  }
  updateEditTentSelectionUI();
});

// Reset box selection and Tent No. field when modal is closed
$("#viewEditModal").on("hidden.bs.modal", function () {
  $("#viewEditModal .box").removeClass("selected current-assignment is-filtered-out").attr("aria-pressed", "false");
  $("#viewEditTentNo").val("");
  $("#editTentSearch").val("");
  $("#viewEditForm").removeClass("was-validated");
  $("#editFormStatus, #editTentSelectionMessage").text("");
  updateEditTentSelectionUI();
});

$("#editTentSearch").on("input", function () {
  var query = $(this).val().trim();
  $("#viewEditModal .box").each(function () {
    $(this).toggleClass("is-filtered-out", query !== "" && !String($(this).data("box")).includes(query));
  });
});
// Add this form submission handler to your tracking.js file
$(function () {
  $("#viewEditForm").on("submit", function (e) {
    e.preventDefault();
    var form = this;
    var requestedCount = parseInt($("#viewEditNoOfTents").val()) || 0;
    var selectedCount = $("#viewEditModal .box.selected").length;
    $("#editFormStatus").text("");

    var hasPartialAssignment = selectedCount > 0 && requestedCount !== selectedCount;
    var hasStatusWithoutAssignment = selectedCount === 0 && $("#viewEditStatus").val() !== "Pending";
    if (!form.checkValidity() || hasPartialAssignment || hasStatusWithoutAssignment) {
      form.classList.add("was-validated");
      updateEditTentSelectionUI(
        hasPartialAssignment
          ? "The selected tent count must match the requested quantity."
          : hasStatusWithoutAssignment
            ? "Assign tents before changing this request from Pending."
            : ""
      );
      form.querySelector(":invalid")?.focus();
      return;
    }

    var submitButton = $("#viewEditSubmit");
    submitButton.prop("disabled", true).html('<span class="spinner-border spinner-border-sm" aria-hidden="true"></span> Saving');
    $("#editFormStatus").text("Saving changes...");
    var formData = new FormData();
    formData.append("id", $("#id").val());
    formData.append("tent_no1", $("#viewEditNoOfTents").val());
    formData.append("datepicker1", $("#viewEditDate").val());
    formData.append("name1", $("#viewEditName").val());
    formData.append("contact1", $("#viewEditContactNo").val());
    formData.append("tentno", $("#viewEditTentNo").val());
    formData.append("Location1", $("#viewEditLocation").val());
    formData.append("purpose1", $("#viewEditPurpose").val());
    formData.append("status", $("#viewEditStatus").val());
    formData.append("duration1", $("#viewEditRetrievalDate").val());
    formData.append("address1", $("#viewEditAddress").val()); // Added address field

    $.ajax({
      url: "update_data.php",
      type: "POST",
      data: formData,
      processData: false,
      contentType: false,
      success: function (response) {
        var result = typeof response === "string" ? JSON.parse(response) : response;
        if (result.success === false) {
          $("#editFormStatus").text(result.message || "The record could not be updated.");
          return;
        }
        $("#editFormStatus").text("Changes saved.");
        bootstrap.Modal.getInstance(document.getElementById("viewEditModal"))?.hide();
        location.reload();
      },
      error: function (xhr, status, error) {
        console.error("Update failed:", error);
        console.error("XHR Response:", xhr.responseText);
        $("#editFormStatus").text(xhr.responseJSON?.message || "Failed to update tent data. Please try again.");
      },
      complete: function () {
        submitButton.prop("disabled", false).html('<i class="fas fa-save" aria-hidden="true"></i> Save Changes');
      },
    });
  });
});
