// Native POST works before hydration and with scripts disabled.
use leptos::prelude::*;
use leptos_router::hooks::use_query_map;

#[component]
pub fn TaskForm() -> impl IntoView {
    let query = use_query_map();
    let message = move || match query.read().get("saved").as_deref() {
        Some("yes") => "Task saved.",
        Some("no") => "Unable to save. Check the title and try again.",
        _ => "",
    };

    view! {
        <form method="post" action="/api/save_task">
            <TaskTitle/>
            <button type="submit">"Save task"</button>
            <p role="status">{message}</p>
        </form>
    }
}

// Keep the router, query state and form submission outside the island.
#[cfg_attr(any(feature = "ssr-islands", feature = "hydrate-islands"), island)]
#[cfg_attr(
    not(any(feature = "ssr-islands", feature = "hydrate-islands")),
    component
)]
pub fn TaskTitle() -> impl IntoView {
    let (used, set_used) = signal(None::<usize>);
    let hint = move || match used.get() {
        Some(bytes) => format!("{bytes} of 120 UTF-8 bytes"),
        None => "Up to 120 UTF-8 bytes".to_owned(),
    };
    view! {
        <div class="field">
            <label for="title">"Task title"</label>
            <input
                id="title" name="title" required maxlength="120" aria-describedby="hint"
                on:input=move |ev| set_used.set(Some(event_target_value(&ev).len()))
            />
            <small id="hint">{hint}". Stored in this site's D1 database."</small>
        </div>
    }
}

#[server(name = SaveTask, endpoint = "save_task")]
pub async fn save_task(title: String) -> Result<(), ServerFnError> {
    let result = crate::server::run(insert(title)).await;
    leptos_axum::redirect(if result.is_ok() {
        "/?saved=yes"
    } else {
        "/?saved=no"
    });
    result
}

#[cfg(feature = "ssr")]
async fn insert(title: String) -> crate::server::AppResult<()> {
    use crate::server::{d1::write_context, AppError};
    use worker::D1Type;

    let title = title.trim();
    if title.is_empty() || title.len() > 120 || title.chars().any(char::is_control) {
        return Err(AppError::client(
            "Use a task title of 1 to 120 UTF-8 bytes.",
        ));
    }
    let (db, session, admission) = write_context().await?;
    let owner = D1Type::Text(&session);
    let text = D1Type::Text(title);
    let network = D1Type::Text(&admission);
    let id = db
        .prepare(
            "INSERT INTO todos (session_id, title, admission_key)
             SELECT ?1, ?2, ?3
             WHERE (SELECT COUNT(*) FROM todos WHERE session_id = ?1) < 200
               AND (SELECT COUNT(*) FROM todos WHERE admission_key = ?3) < 200
               AND (SELECT COUNT(*) FROM todos) < 5000
             RETURNING id",
        )
        .bind_refs([&owner, &text, &network])
        .map_err(|_| AppError::Internal)?
        .first::<i64>(Some("id"))
        .await
        .map_err(|_| AppError::Internal)?;
    id.map(|_| ())
        .ok_or_else(|| AppError::client("Storage limit reached."))
}
